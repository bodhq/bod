import { useMemo } from "react";

import { formatLocale } from "../../i18n/languages";
import { useTranslation } from "../../i18n/runtime";
import { DatePicker } from "../../ui/forms/DatePicker";
import { addDays, monday } from "../school";
import { DayStrip } from "./DayStrip";

export function DayNavigator({
  value,
  onChange,
  compact = false,
  week = false,
}: {
  value: string;
  onChange: (day: string) => void;
  compact?: boolean;
  week?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = formatLocale(i18n.language);
  const start = week ? monday(value) : undefined;
  const days = useMemo(() => {
    if (!start) return [];
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const label = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
    return Array.from({ length: 7 }, (_, index) => {
      const day = addDays(start, index);
      const date = new Date(day);
      return { value: day, date: day, weekday: weekday.format(date), label: label.format(date) };
    });
  }, [start, locale]);
  return (
    <div className="day-selector">
      <div className="day-navigator" data-compact={compact}>
        <DatePicker
          required
          selection={week ? "week" : "day"}
          label={compact ? undefined : t(week ? "date.week" : "time.day")}
          aria-label={t(week ? "date.week" : "time.day")}
          fieldWidth="standard"
          value={value}
          onChange={onChange}
        />
      </div>
      {week && <DayStrip label={t("time.weekDay")} value={value} onChange={onChange} days={days} />}
    </div>
  );
}
