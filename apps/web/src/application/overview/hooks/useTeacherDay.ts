import {
  addDays,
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
import { chronologicalSchedule, lessonPhase, teachingDay, teachingDayTitle } from "../day";

export function useTeacherDay() {
  const {
    classbook: { buildJournalDay, getMyLessons },
    timetable: { scheduleNames, timetableQueries },
  } = useOverviewApis();
  const user = useAuthUser();
  const can = usePermissions();
  const { day, now } = useSchoolDay();
  const from = `${day.slice(0, 7)}-01`;
  const to = addDays(day, 8);
  const schedule = useQuery({
    ...timetableQueries.week(day, to),
    enabled: can("timetable.read"),
  });
  const lessons = useQuery({
    queryKey: [...workspaceKey, "teacher-dashboard-lessons", from, to],
    queryFn: ({ signal }) => getMyLessons(signal, { from, to }),
    enabled: can("classbook.read"),
  });
  const references = useReferenceNames(["subjects", "teaching_groups", "rooms"]);
  const planned = chronologicalSchedule(schedule.data ?? []).filter(
    (lesson) => lesson.teacher_id === user?.id,
  );
  const entries = (lessons.data ?? []).filter((entry) => entry.actual_teacher_id === user?.id);
  const names = scheduleNames(planned, references);
  const scheduleDay = teachingDay([...planned, ...entries], day, now);
  const scheduleTitle = teachingDayTitle(scheduleDay, day);
  const journal = buildJournalDay(entries, planned, scheduleDay);
  const pages = [...journal.pages].sort(
    (a, b) =>
      Number(
        lessonPhase(b.starts, b.entry?.ends_at ?? b.lesson?.ends_at ?? b.starts, now) === "current",
      ) -
      Number(
        lessonPhase(a.starts, a.entry?.ends_at ?? a.lesson?.ends_at ?? a.starts, now) === "current",
      ),
  );
  const olderDrafts = entries
    .filter((entry) => entry.status === "draft" && schoolDay(entry.starts_at) < scheduleDay)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const ready =
    (!can("timetable.read") || schedule.data !== undefined) &&
    (!can("classbook.read") || lessons.data !== undefined);
  const content = queryContent({
    data: ready ? pages : undefined,
    error: schedule.error ?? lessons.error,
    isError:
      (can("timetable.read") && schedule.isError) || (can("classbook.read") && lessons.isError),
    isFetching:
      (can("timetable.read") && schedule.isFetching) ||
      (can("classbook.read") && lessons.isFetching),
  });
  const retryContent = () =>
    Promise.all([
      ...(can("timetable.read") ? [schedule.refetch()] : []),
      ...(can("classbook.read") ? [lessons.refetch()] : []),
    ]);
  return {
    content,
    retryContent,
    day,
    now,
    can,
    schedule,
    lessons,
    names,
    pages,
    completed: journal.completed,
    scheduleDay,
    scheduleTitle,
    olderDrafts,
  };
}
