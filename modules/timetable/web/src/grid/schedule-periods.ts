import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ScheduleBellSchedule } from "../schedule/api";
import type { TimetablePeriod } from "./TimetableGrid";

import { timeLabel } from "@bod/core";

// stejny cas predstavuje jednu bunku; skutecna vyuka nesmi zmizet pri chybejicim zvoneni
export function schedulePeriods(
  lessons: ScheduleLesson[],
  schedules: ScheduleBellSchedule[],
): TimetablePeriod[] {
  const versions = new Set(lessons.map((lesson) => lesson.timetable_version_id));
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
