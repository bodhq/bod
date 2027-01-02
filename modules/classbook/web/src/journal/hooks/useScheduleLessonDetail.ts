import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  i18n as moduleI18n,
  personIdFor,
  schoolDay,
  useAuthStore,
  useAuthUser,
  useTranslation as useModuleTranslation,
  usePermissions,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { lessonChanges } from "@bod/timetable";
import { useQuery } from "@tanstack/react-query";

import { getLessonDetail, getMyLessons } from "../api";
import { matchesScheduledLesson } from "../journal";
import { getPendingLessonExcuses } from "../lesson-detail-api";

function scheduledEntries(entries: ClassbookEntriesRead[], lesson: ScheduleLesson) {
  const exact = lesson.lesson_occurrence_id
    ? entries.filter(
        (item) =>
          !item.extra_lesson_id && item.lesson_occurrence_id === lesson.lesson_occurrence_id,
      )
    : [];
  return exact.length ? exact : entries.filter((item) => matchesScheduledLesson(item, lesson));
}

export function useScheduleLessonDetail(
  lesson: ScheduleLesson,
  student: string,
  schedule: ScheduleLesson[],
) {
  useModuleTranslation("classbook");
  const can = usePermissions();
  const user = useAuthUser();
  const role = schoolRole(user);
  const personal = role === "student" || role === "parent";
  const canRead = can("classbook.read");
  const session = useAuthStore((state) => state.sessionVersion);
  const day = schoolDay(lesson.starts_at);
  const entries = useQuery({
    queryKey: [...workspaceKey, "schedule-lesson-entries", day, session],
    queryFn: ({ signal }) =>
      getMyLessons(signal, {
        from: day,
        to: addDays(day, 1),
      }),
    enabled: canRead,
  });
  const matches = canRead && entries.data ? scheduledEntries(entries.data, lesson) : [];
  const ambiguous = matches.length > 1;
  const entry = ambiguous ? undefined : matches[0];
  const detail = useQuery({
    queryKey: [...workspaceKey, "lesson-detail", entry?.id, session],
    queryFn: async ({ signal }) => {
      const result = await getLessonDetail(entry?.id ?? "", signal);
      if (result.lesson.id !== entry?.id || !matchesScheduledLesson(result.lesson, lesson))
        throw new Error(moduleI18n.t("classbook:copy.couldNotLoadTheRecordAndAttendance"));
      return result;
    },
    enabled: canRead && !!entry,
  });
  const recorded = detail.data?.lesson ?? entry;
  const participants = (detail.data?.participants ?? []).filter((person) =>
    role === "student"
      ? person.student_id === personIdFor(user)
      : role === "parent" && student
        ? person.student_id === student
        : true,
  );
  const studentIds = participants.map((person) => person.student_id).sort();
  const excuses = useQuery({
    queryKey: [...workspaceKey, "lesson-pending-excuses", entry?.id, studentIds, session],
    queryFn: ({ signal }) => getPendingLessonExcuses(entry?.id ?? "", studentIds, signal),
    enabled:
      personal &&
      can("attendance.request") &&
      !!entry &&
      participants.some((person) => person.attendance && person.attendance.status !== "present"),
  });
  const rooms = new Map(
    schedule
      .filter((item) => item.room_id)
      .map((item) => [item.room_id, item.room_code ?? item.room_name]),
  );
  const recordedRoom =
    recorded && (recorded.actual_room_id ?? null) !== (lesson.room_id ?? null)
      ? recorded.actual_room_id
        ? (rooms.get(recorded.actual_room_id) ?? moduleI18n.t("classbook:copy.differentRoom"))
        : moduleI18n.t("classbook:copy.roomNotAssigned")
      : undefined;
  return {
    day,
    canRead,
    personal,
    canWrite:
      !ambiguous &&
      can("classbook.write") &&
      lesson.teacher_id === personIdFor(user) &&
      lesson.change_type !== "cancelled",
    entries,
    detail,
    recorded,
    recordedRoom,
    participants,
    excuses,
    hasChanges: Object.values(lessonChanges(lesson)).some(Boolean),
    loading: canRead && (entries.isPending || (!!entry && detail.isPending)),
    error:
      entries.error ??
      detail.error ??
      (ambiguous ? new Error(moduleI18n.t("classbook:copy.ambiguousRecord")) : null),
    retry: () => {
      void entries.refetch();
      if (entry) void detail.refetch();
    },
    summary: {
      present: participants.filter((person) => person.attendance?.status === "present").length,
      absent: participants.filter((person) => person.attendance?.status === "absent").length,
      late: participants.filter((person) => person.attendance?.status === "late").length,
      released: participants.filter((person) => person.attendance?.status === "released_early")
        .length,
      missing: participants.filter((person) => !person.attendance).length,
    },
  };
}
