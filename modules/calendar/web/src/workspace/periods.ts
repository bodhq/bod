import { addDays, i18n } from "@bod/core";

export function calendarPresets(day: string) {
  return [
    { from: day, to: day, label: i18n.t("calendar:currentDay") },
    { from: day, to: addDays(day, 6), label: i18n.t("calendar:nextWeek") },
    { from: day, to: addDays(day, 29), label: i18n.t("calendar:nextMonth") },
  ];
}
