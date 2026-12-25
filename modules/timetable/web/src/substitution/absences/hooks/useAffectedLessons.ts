import type { Row } from "@bod/core";

import { addDays, schoolDay, usePageSeries } from "@bod/core";

import { scheduleQueries } from "../../../schedule/queries";

const week = 7;

export function useAffectedLessons(absence: Row) {
  const start = Date.parse(String(absence.starts_at));
  const end = Date.parse(String(absence.ends_at));
  const firstDay = schoolDay(new Date(start).toISOString());
  // konec o pulnoci uz nezasahuje do nasledujiciho dne
  const lastDay = schoolDay(new Date(end - 1).toISOString());
  const days = Math.round((Date.parse(lastDay) - Date.parse(firstDay)) / 86400000) + 1;
  const schedule = usePageSeries(
    (offset) => ({
      ...scheduleQueries.week(
        addDays(firstDay, offset),
        addDays(firstDay, Math.min(days, offset + week)),
      ),
      staleTime: 0,
    }),
    { size: week, count: () => week, total: () => days, merge: (pages) => pages.flat() },
  );
  const lessons = (schedule.data ?? [])
    .filter(
      (lesson) =>
        lesson.teacher_id === absence.teacher_id &&
        lesson.change_type !== "cancelled" &&
        Date.parse(lesson.starts_at) < end &&
        Date.parse(lesson.ends_at) > start,
    )
    .sort(
      (a, b) =>
        Date.parse(a.starts_at) - Date.parse(b.starts_at) ||
        a.group_name.localeCompare(b.group_name),
    );
  const loaded = Math.min(days, schedule.continuation.loaded);
  return {
    schedule,
    lessons,
    firstDay,
    through: loaded ? addDays(firstDay, loaded - 1) : firstDay,
    partial: loaded < days,
  };
}
