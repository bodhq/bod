import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  dateLabel,
  i18n as moduleI18n,
  personIdFor,
  schoolDay,
  useAuthUser,
  useTranslation as useModuleTranslation,
  usePermissions,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";

import { getLessonDetail, getMyLessons } from "../api";
import { getPendingLessonExcuses } from "../lesson-detail-api";

export function matchesScheduledLesson(entry: ClassbookEntriesRead, lesson: ScheduleLesson) {
  return (
    (!!lesson.lesson_occurrence_id && entry.lesson_occurrence_id === lesson.lesson_occurrence_id) ||
    (Date.parse(entry.starts_at) === Date.parse(lesson.starts_at) &&
      Date.parse(entry.ends_at) === Date.parse(lesson.ends_at) &&
      entry.group_id === lesson.group_id &&
      entry.subject_id === lesson.subject_id &&
      entry.actual_teacher_id === lesson.teacher_id)
  );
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
  const day = schoolDay(lesson.starts_at);
  const entries = useQuery({
    queryKey: [...workspaceKey, "schedule-lesson-entries", day],
    queryFn: ({ signal }) =>
      getMyLessons(signal, {
        from: day,
        to: addDays(day, 1),
      }),
    enabled: canRead,
  });
  const entry = entries.data?.find((item) => matchesScheduledLesson(item, lesson));
  const detail = useQuery({
    queryKey: [...workspaceKey, "lesson-detail", entry?.id],
    queryFn: ({ signal }) => getLessonDetail(entry?.id ?? "", signal),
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
    queryKey: [...workspaceKey, "lesson-pending-excuses", entry?.id, studentIds],
    queryFn: ({ signal }) => getPendingLessonExcuses(entry?.id ?? "", studentIds, signal),
    enabled:
      personal &&
      can("attendance.request") &&
      !!entry &&
      participants.some((person) => person.attendance && person.attendance.status !== "present"),
  });
  const teachers = new Map(schedule.map((item) => [item.teacher_id, item.teacher_name]));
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
  const changes = [
    ...(Date.parse(lesson.original_starts_at) !== Date.parse(lesson.starts_at) ||
    Date.parse(lesson.original_ends_at) !== Date.parse(lesson.ends_at)
      ? [
          {
            label: moduleI18n.t("classbook:copy.lessonTime"),
            before: `${dateLabel(lesson.original_starts_at, true)}–${dateLabel(lesson.original_ends_at, true)}`,
            after: `${dateLabel(lesson.starts_at, true)}–${dateLabel(lesson.ends_at, true)}`,
          },
        ]
      : []),
    ...(lesson.original_teacher_id !== lesson.teacher_id
      ? [
          {
            label: moduleI18n.t("classbook:copy.teacher"),
            before:
              teachers.get(lesson.original_teacher_id) ??
              moduleI18n.t("classbook:copy.originalTeacher"),
            after: lesson.teacher_name,
          },
        ]
      : []),
    ...(lesson.original_room_id !== lesson.room_id
      ? [
          {
            label: moduleI18n.t("classbook:copy.room"),
            before: lesson.original_room_id
              ? (rooms.get(lesson.original_room_id) ?? moduleI18n.t("classbook:copy.originalRoom"))
              : moduleI18n.t("classbook:copy.roomNotAssigned"),
            after:
              lesson.room_code ??
              lesson.room_name ??
              moduleI18n.t("classbook:copy.roomNotAssigned"),
          },
        ]
      : []),
  ];
  return {
    day,
    canRead,
    personal,
    canWrite:
      can("classbook.write") &&
      lesson.teacher_id === personIdFor(user) &&
      lesson.change_type !== "cancelled",
    entries,
    detail,
    recorded,
    recordedRoom,
    participants,
    excuses,
    changes,
    loading: canRead && (entries.isPending || (!!entry && detail.isPending)),
    error: entries.error ?? detail.error,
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
