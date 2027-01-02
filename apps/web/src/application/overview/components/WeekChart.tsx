import type { OverviewWeek } from "../hooks/useWeek";

import {
  ChoiceGroup,
  dateLabel,
  formatLocale,
  ItemTitle,
  Skeleton,
  standaloneLabel,
  useTranslation,
} from "@bod/core";

// pri prvnim nacitani tydne, tyden bez vyuky je samostatny stav.
export function WeekPlaceholder({ chart = false }: { chart?: boolean }) {
  return (
    <>
      <div className="overview-week-loading" aria-hidden="true">
        {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((day) => (
          <span key={day} className="overview-bar">
            <span>
              <Skeleton grouped />
            </span>
            <strong>
              <Skeleton grouped />
            </strong>
            {chart && (
              <span className="overview-load">
                <Skeleton grouped />
              </span>
            )}
            {chart && (
              <span className="overview-bar-count">
                <Skeleton grouped />
              </span>
            )}
          </span>
        ))}
      </div>
      {chart && (
        <>
          <div className="overview-period" aria-hidden="true">
            <ItemTitle>
              <Skeleton variant="value" />
            </ItemTitle>
          </div>
          <div className="overview-row-detail" aria-hidden="true">
            <Skeleton variant="value" />
            <Skeleton variant="value" />
          </div>
        </>
      )}
    </>
  );
}

// pro tydenni souhrn, hodiny vybraneho dne zobraz v DaySchedule.
export function WeekChart({ week, chart = false }: { week: OverviewWeek; chart?: boolean }) {
  const { t, i18n } = useTranslation("overview");
  const peak = Math.max(1, ...week.counts);
  const weekday = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    weekday: "short",
    timeZone: "UTC",
  });
  const dateNumber = new Intl.NumberFormat(formatLocale(i18n.language));
  return (
    <ChoiceGroup
      className="overview-week"
      variant="filter"
      layout="grid"
      stretch
      label={t("week.label")}
      selectedRef={week.selectedRef}
      value={week.selected}
      onChange={week.select}
      options={week.dates.map((date, index) => {
        const count = week.counts[index] ?? 0;
        const value = new Date(`${date}T12:00:00Z`);
        const day = standaloneLabel(weekday.format(value), i18n.language);
        return {
          value: date,
          label: t("week.day", { day, date: dateLabel(date), count }),
          content: (
            <span className="overview-bar" aria-hidden="true">
              <span>{day}</span>
              <strong>{dateNumber.format(value.getUTCDate())}</strong>
              {chart && (
                <span className="overview-load">
                  <span style={{ height: `${(count / peak) * 100}%` }} />
                </span>
              )}
              {chart && (
                <span className="overview-bar-count">
                  <span>{t("week.count", { count })}</span>
                  <span>{t("week.compact", { count })}</span>
                </span>
              )}
            </span>
          ),
        };
      })}
    />
  );
}
