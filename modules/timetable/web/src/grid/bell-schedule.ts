import { i18n as moduleI18n } from "@bod/core";
export const bellDayDefaults = {
  start: "08:00",
  count: 6,
  duration: 45,
  pause: 10,
  longPause: 20,
  longAfter: 2,
};

// Bounds for generating a whole day locally. Individual API slots only carry times.
export const bellDayLimits = {
  count: { min: 1, max: 12 },
  duration: { min: 15, max: 180 },
  pause: { min: 0, max: 90 },
  longPause: { min: 0, max: 120 },
} as const;

function within(value: number, { min, max }: { min: number; max: number }) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function clockMinutes(value: string) {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59)
    throw new Error(moduleI18n.t("timetable:copy.enterAValidTime"));
  return Number(match[1]) * 60 + Number(match[2]);
}

export function clockTime(minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440)
    throw new Error(moduleI18n.t("timetable:copy.teachingMustFinishWithinTheSameDay"));
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;
}

export function buildBellDay(
  start: string,
  count: number,
  duration: number,
  pause: number,
  longPause: number,
  longAfter: number,
) {
  if (
    !within(count, bellDayLimits.count) ||
    !within(duration, bellDayLimits.duration) ||
    !within(pause, bellDayLimits.pause) ||
    !within(longPause, bellDayLimits.longPause) ||
    !within(longAfter, { min: 0, max: bellDayLimits.count.max })
  )
    throw new Error(moduleI18n.t("timetable:copy.checkTheNumberOfPeriodsAndThe"));
  let next = clockMinutes(start);
  return Array.from({ length: count }, (_, index) => {
    const row = {
      position: index + 1,
      start_time: clockTime(next),
      end_time: clockTime(next + duration),
    };
    next += duration + (index + 1 === longAfter ? longPause : pause);
    return row;
  });
}
