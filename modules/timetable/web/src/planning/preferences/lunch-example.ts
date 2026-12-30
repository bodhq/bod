import type { Row } from "@bod/core";

export function lunchMinutes(value: unknown) {
  const [hour = Number.NaN, minute = Number.NaN] = String(value ?? "")
    .split(":")
    .map(Number);
  return hour * 60 + minute;
}

// A bell period is indivisible, even when only part of it falls inside lunch.
export function lunchOverlap(slots: Row[], start: number, end: number) {
  const periods = slots
    .map((slot) => ({
      from: lunchMinutes(slot.start_time),
      to: lunchMinutes(slot.end_time),
    }))
    .filter((period) => period.from < end && period.to > start && period.from < period.to)
    .sort((a, b) => a.from - b.from);
  const first = periods[0];
  if (!first || first.from >= start) return;
  return first;
}
