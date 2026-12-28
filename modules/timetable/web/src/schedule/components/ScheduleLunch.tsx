import type { LunchInterval } from "@bod/api-client";
import type { TimetablePeriod } from "../../grid/components/TimetableGrid";

import { Stack, useTranslation } from "@bod/core";

export function scheduleLunchIntervals(intervals: LunchInterval[], day: string, scope: string) {
  const [kind, id] = scope.split(":");
  const rows = intervals.filter(
    (row) =>
      row.date === day &&
      row.status !== "disabled" &&
      (kind === "class"
        ? row.class_id === id
        : kind === "group"
          ? row.group_id === id
          : kind === "teacher"
            ? row.teacher_id === id
            : !kind && !row.teacher_id),
  );
  const unique = new Map<string, { interval: LunchInterval; groups: Set<string> }>();
  for (const row of rows) {
    const key = `${row.status}:${row.starts_at}:${row.ends_at}`;
    const item = unique.get(key) ?? { interval: row, groups: new Set<string>() };
    if (row.group_name) item.groups.add(row.group_name);
    unique.set(key, item);
  }
  return [...unique.values()].map(({ interval, groups }) =>
    groups.size ? { ...interval, group_name: [...groups].join(", ") } : interval,
  );
}

export function lunchPeriod(
  intervals: LunchInterval[],
  periods: TimetablePeriod[],
  occupied: (period: TimetablePeriod) => boolean,
) {
  const interval = intervals[0];
  if (
    intervals.length !== 1 ||
    interval?.status !== "found" ||
    !interval.starts_at ||
    !interval.ends_at
  )
    return;
  const start = interval.starts_at.slice(0, 5);
  const end = interval.ends_at.slice(0, 5);
  const matches = periods.filter((period) => start <= period.start && period.end <= end);
  const slot = matches[0];
  if (!slot || matches.length !== 1) return;
  const lessons = periods.filter(occupied);
  if (
    !lessons.some((period) => period.end <= start) ||
    !lessons.some((period) => period.start >= end || period.end === start) ||
    lessons.some((period) => period.start < end && period.end > start)
  )
    return;
  return { id: slot.id, start, end };
}

export function ScheduleLunch({ intervals }: { intervals: LunchInterval[] }) {
  const { t } = useTranslation("timetable");
  if (!intervals.length) return null;
  return (
    <Stack spacing="label">
      {intervals.map((row) => (
        <span key={`${row.status}:${row.starts_at}:${row.ends_at}`}>
          {row.status === "found" && row.starts_at && row.ends_at
            ? t("schedule.lunchInterval", {
                from: row.starts_at.slice(0, 5),
                to: row.ends_at.slice(0, 5),
              })
            : t(row.status === "invalid" ? "schedule.lunchUnverified" : "schedule.lunchMissing")}
          {intervals.length > 1 && row.group_name ? ` (${row.group_name})` : ""}
        </span>
      ))}
    </Stack>
  );
}
