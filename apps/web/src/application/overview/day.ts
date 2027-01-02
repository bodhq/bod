import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { addDays, i18n as moduleI18n, schoolDay } from "@bod/core";

export function teachingDay(
  lessons: { starts_at: string; ends_at: string }[],
  today: string,
  now: number | null,
) {
  const next = [...lessons]
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .find(
      (lesson) =>
        schoolDay(lesson.starts_at) >= today && (now == null || Date.parse(lesson.ends_at) > now),
    );
  return next ? schoolDay(next.starts_at) : today;
}

export function teachingDayTitle(day: string, today: string) {
  return day === today
    ? moduleI18n.t("application:copy.todaySLessons")
    : day === addDays(today, 1)
      ? moduleI18n.t("application:copy.tomorrowSLessons")
      : moduleI18n.t("overview:day.title");
}

export function lessonPhase(starts: string, ends: string, now: number | null) {
  if (now == null) return null;
  if (Date.parse(ends) <= now) return "ended";
  return Date.parse(starts) <= now ? "current" : "upcoming";
}

export function bySchoolDay<T extends { starts_at: string }>(items: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const day = schoolDay(item.starts_at);
    const group = groups.get(day);
    if (group) group.push(item);
    else groups.set(day, [item]);
  }
  return groups;
}

export function chronologicalSchedule(lessons: ScheduleLesson[]) {
  return lessons
    .filter((lesson) => lesson.change_type !== "cancelled")
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}
