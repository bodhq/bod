import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { addDays, schoolDay } from "@/core/time/school";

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
    ? "Dnešní výuka"
    : day === addDays(today, 1)
      ? "Zítřejší výuka"
      : "Nejbližší výuka";
}

export function lessonPhase(starts: string, ends: string, now: number | null) {
  if (now == null) return null;
  if (Date.parse(ends) <= now) return "ended";
  return Date.parse(starts) <= now ? "current" : "upcoming";
}

export function chronologicalSchedule(lessons: ScheduleLesson[]) {
  return [...lessons]
    .filter((lesson) => lesson.change_type !== "cancelled")
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}
