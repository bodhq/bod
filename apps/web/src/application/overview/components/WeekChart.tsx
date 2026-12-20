import type { OverviewWeek } from "../hooks/useWeek";

import { ChoiceGroup, dateLabel, formatLocale, Skeleton, useTranslation } from "@bod/core";

export function WeekPlaceholder() {
  return (
    <div className="overview-week-loading" aria-hidden="true">
      {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((i) => (
        <Skeleton key={i} variant="control" />
      ))}
    </div>
  );
}

export function WeekChart({ week }: { week: OverviewWeek }) {
  const { t, i18n } = useTranslation("overview");
  const weekday = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    weekday: "short",
    timeZone: "UTC",
  });
  const dateNumber = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    day: "numeric",
    timeZone: "UTC",
  });
  const peak = Math.max(1, ...week.counts);
  return (
    <ChoiceGroup
      className="overview-week"
      variant="filter"
      layout="scroll"
      label={t("week.label")}
      value={week.selected}
      onChange={week.select}
      options={week.dates.map((date, index) => {
        const count = week.counts[index] ?? 0;
        const value = new Date(`${date}T12:00:00Z`);
        const day = weekday.format(value);
        return {
          value: date,
          label: t("week.day", { day, date: dateLabel(date), count }),
          content: (
            <span className="overview-bar" aria-hidden="true">
              <span>{day}</span>
              <strong>{dateNumber.format(value)}</strong>
              <span className="overview-bar-track">
                <span style={{ width: `${(count / peak) * 100}%` }} />
              </span>
              <span className="overview-bar-count">
                <span>{t("week.count", { count })}</span>
                <span>{t("week.compact", { count })}</span>
              </span>
            </span>
          ),
        };
      })}
    />
  );
}
