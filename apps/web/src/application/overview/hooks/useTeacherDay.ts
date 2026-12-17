import {
  addDays,
  personIdFor,
  queryContent,
  schoolDay,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useSchoolDay,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";
import { chronologicalSchedule, teachingDay, teachingDayTitle } from "../day";

export function useTeacherDay() {
  const { classbook, timetable } = useOverviewApis();
  const user = useAuthUser();
  const can = usePermissions();
  const { day, now } = useSchoolDay();
  const from = `${day.slice(0, 7)}-01`;
  const to = addDays(day, 8);
  const timetableEnabled = !!timetable && can("timetable.read");
  const journalEnabled = !!classbook && can("classbook.read");
  const schedule = useQuery({
    ...(timetable?.timetableQueries.week(day, to) ?? { queryKey: ["overview", "no-timetable"] }),
    enabled: timetableEnabled,
  });
  const lessons = useQuery({
    queryKey: [...workspaceKey, "teacher-dashboard-lessons", from, to],
    queryFn: ({ signal }) => classbook?.getMyLessons(signal, { from, to }) ?? [],
    enabled: journalEnabled,
  });
  const references = useReferenceNames(["subjects", "teaching_groups", "rooms"]);
  const planned = chronologicalSchedule(schedule.data ?? []).filter(
    (lesson) => lesson.teacher_id === personIdFor(user),
  );
  const entries = (lessons.data ?? []).filter(
    (entry) => entry.actual_teacher_id === personIdFor(user),
  );
  const names = timetable?.scheduleNames(planned, references) ?? references;
  const scheduleDay = teachingDay([...planned, ...entries], day, now);
  const journal = classbook?.buildJournalDay(entries, planned, scheduleDay);
  const pages: ReturnType<typeof import("@bod/classbook").buildJournalDay>["pages"] =
    journal?.pages ??
    planned
      .filter((lesson) => schoolDay(lesson.starts_at) === scheduleDay)
      .map((lesson) => ({
        key: `${lesson.timetable_entry_id}:${lesson.starts_at}`,
        starts: lesson.starts_at,
        lesson,
      }));
  const olderDrafts = entries
    .filter((entry) => entry.status === "draft" && schoolDay(entry.starts_at) < scheduleDay)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const content = queryContent({
    data:
      (!timetableEnabled || schedule.data !== undefined) &&
      (!journalEnabled || lessons.data !== undefined)
        ? pages
        : undefined,
    error: schedule.error ?? lessons.error,
    isError: (timetableEnabled && schedule.isError) || (journalEnabled && lessons.isError),
    isFetching: (timetableEnabled && schedule.isFetching) || (journalEnabled && lessons.isFetching),
  });
  const retryContent = () =>
    Promise.all([
      ...(timetableEnabled ? [schedule.refetch()] : []),
      ...(journalEnabled ? [lessons.refetch()] : []),
    ]);
  return {
    content,
    retryContent,
    day,
    now,
    can,
    timetableEnabled,
    journalEnabled,
    lessons,
    names,
    pages,
    completed: journal?.completed ?? 0,
    scheduleDay,
    scheduleTitle: teachingDayTitle(scheduleDay, day),
    olderDrafts,
  };
}
