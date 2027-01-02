import type { ScheduleBellSchedule } from "../schedule/api";
import type { BoardLesson } from "../schedule/board-lesson";
import type { TimetablePeriod } from "./components/TimetableGrid";

import { addDays, standaloneLabel, timeLabel, today } from "@bod/core";

// bez jednoznacneho zvoneni nezobrazujeme smyslenou osu ani delku dne
export function pendingPeriods(schedules: ScheduleBellSchedule[] | undefined) {
  if (!schedules || new Set(schedules.map((row) => row.timetable_version_id)).size !== 1) return [];
  return schedulePeriods([], schedules);
}

export function scheduleDays(start: string, locale: string, regular: boolean) {
  const full = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const detail = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    timeZone: "UTC",
  });
  const current = today();
  // vyber data zahrnuje i vikend, zkraceni patri pouze tydenni mrizce
  return Array.from({ length: 7 }, (_, i) => {
    const id = addDays(start, i);
    const date = new Date(`${id}T12:00:00Z`);
    return {
      id,
      label: standaloneLabel(full.format(date), locale),
      shortLabel: standaloneLabel(short.format(date), locale),
      detail: regular ? undefined : detail.format(date),
      current: !regular && id === current,
    };
  });
}

// stejny cas predstavuje jednu bunku; skutecna vyuka nesmi zmizet pri chybejicim zvoneni
export function schedulePeriods(
  lessons: BoardLesson[],
  schedules: ScheduleBellSchedule[],
): TimetablePeriod[] {
  const versions = new Set(
    lessons.flatMap((lesson) =>
      "timetable_version_id" in lesson ? [lesson.timetable_version_id] : [],
    ),
  );
  const periods = new Map<string, TimetablePeriod>();
  const positions = new Map<string, Set<number>>();
  for (const schedule of schedules) {
    if (versions.size && !versions.has(schedule.timetable_version_id)) continue;
    for (const slot of schedule.time_slots) {
      const start = slot.start_time.slice(0, 5),
        end = slot.end_time.slice(0, 5);
      const id = `${start}:${end}`;
      periods.set(id, { id, start, end });
      const numbers = positions.get(id) ?? new Set<number>();
      numbers.add(slot.position);
      positions.set(id, numbers);
    }
  }
  for (const lesson of lessons) {
    const start = timeLabel(lesson.starts_at),
      end = timeLabel(lesson.ends_at);
    const id = `${start}:${end}`;
    if (!periods.has(id)) periods.set(id, { id, start, end });
  }
  const result = [...periods.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  for (const period of result) {
    const numbers = positions.get(period.id);
    if (numbers?.size === 1) period.position = [...numbers][0];
  }
  const duplicates = new Set(
    result
      .filter(
        (period, index) =>
          period.position != null &&
          result.some(
            (other, otherIndex) => otherIndex !== index && other.position === period.position,
          ),
      )
      .map((period) => period.position),
  );
  return result.map((period) =>
    duplicates.has(period.position) ? { ...period, position: undefined } : period,
  );
}
