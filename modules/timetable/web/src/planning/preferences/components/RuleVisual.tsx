import type { Row } from "@bod/core";
import type { CSSProperties } from "react";
import type { PreferenceCode } from "../options";

import { DetailList, useTranslation } from "@bod/core";

import { dailyEnd, dailyEndOverrides, dayName } from "../daily-ends";
import { RuleSummary } from "../RuleSummary";

export function RuleVisual({
  code,
  parameters,
  slots,
  roomName,
}: {
  code: PreferenceCode;
  parameters: Row;
  slots: Row[];
  roomName: (id: string) => string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const hasDailyEnds =
    code === "avoid_late_ends" && Object.keys(dailyEndOverrides(parameters)).length > 0;
  const clock = (key: string) => String(parameters[key] ?? "").slice(0, 5);
  const numeric =
    code === "lunch_break"
      ? parameters.duration_minutes
      : code === "minimize_gaps"
        ? parameters.max_gaps
        : code === "spread_subjects"
          ? parameters.max_periods_per_day
          : null;
  const days =
    code === "spread_subjects"
      ? [1, 2, 3, 4, 5, 6, 7]
      : (parameters.preferred_days as number[] | undefined);
  const timeline =
    code === "lunch_break" ||
    code === "avoid_late_ends" ||
    code === "teacher_time" ||
    code === "teaching_time";
  const minutes = (value: string) => {
    const [h = Number.NaN, m = Number.NaN] = value.split(":").map(Number);
    return h * 60 + m;
  };
  const starts = slots.map((slot) => String(slot.start_time).slice(0, 5)).sort();
  const ends = slots.map((slot) => String(slot.end_time).slice(0, 5)).sort();
  const windowStart =
    code === "lunch_break"
      ? clock("window_start")
      : code === "avoid_late_ends"
        ? (starts[0] ?? "")
        : clock("earliest_start") || starts[0] || "";
  const windowEnd =
    code === "lunch_break" ? clock("window_end") : clock("latest_end") || ends.at(-1) || "";
  const lower = Math.min(minutes(starts[0] || windowStart), minutes(windowStart));
  const upper = Math.max(minutes(ends.at(-1) || windowEnd), minutes(windowEnd));
  const valid =
    timeline &&
    Number.isFinite(lower) &&
    Number.isFinite(upper) &&
    upper > lower &&
    minutes(windowEnd) > minutes(windowStart) &&
    (code === "lunch_break" ||
      code === "avoid_late_ends" ||
      !!clock("earliest_start") ||
      !!clock("latest_end"));
  const metricLabel =
    code === "lunch_break"
      ? "priority.visual.lunchLength"
      : code === "minimize_gaps"
        ? "priority.field.max_gaps"
        : "priority.visual.dailySubjects";
  return (
    <div className="planner-rule-visual">
      {numeric != null ? (
        <div className="planner-rule-metric">
          <strong>
            {String(numeric)}
            {code === "lunch_break" && <small>{t("priority.visual.minutes")}</small>}
          </strong>
          <span>{t(metricLabel)}</span>
        </div>
      ) : code === "avoid_late_ends" ? (
        <div className="planner-rule-metric">
          <strong>{clock("latest_end")}</strong>
          <span>{t("priority.field.latest_end")}</span>
        </div>
      ) : (
        <p>
          {code === "minimize_transfers" ? (
            t("priority.visual.empty.minimize_transfers")
          ) : (
            <RuleSummary code={code} parameters={parameters} roomName={roomName} />
          )}
        </p>
      )}
      {code === "spread_subjects" && (
        <p>{t("priority.visual.spacing", { value: Number(parameters.min_day_distance) })}</p>
      )}
      {hasDailyEnds && (
        <DetailList
          items={[1, 2, 3, 4, 5, 6, 7].map((day) => ({
            key: String(day),
            label: dayName(day, i18n.resolvedLanguage),
            value:
              dailyEnd(parameters, day) === null
                ? t("priority.noEndPreference")
                : dailyEnd(parameters, day)?.slice(0, 5),
          }))}
        />
      )}
      {valid && !hasDailyEnds && (
        <figure className="planner-rule-time">
          <figcaption>
            {t("priority.visual.window", { start: windowStart, end: windowEnd })}
          </figcaption>
          <div className="planner-rule-time-axis" aria-hidden="true">
            <span
              style={
                {
                  "--rule-start": `${(100 * (minutes(windowStart) - lower)) / (upper - lower)}%`,
                  "--rule-span": `${(100 * (minutes(windowEnd) - minutes(windowStart))) / (upper - lower)}%`,
                } as CSSProperties
              }
            />
          </div>
          <div className="planner-rule-time-labels" aria-hidden="true">
            <span>{starts[0] && minutes(starts[0]) === lower ? starts[0] : windowStart}</span>
            <span>
              {ends.at(-1) && minutes(ends.at(-1) ?? "") === upper ? ends.at(-1) : windowEnd}
            </span>
          </div>
        </figure>
      )}
      {!!days?.length && (
        <ol
          className="planner-rule-days"
          aria-label={t(
            code === "spread_subjects" ? "priority.visual.dailySubjects" : "priority.days",
          )}
        >
          {(code === "spread_subjects" ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6, 7]).map(
            (day) => (
              <li
                key={day}
                data-preferred={(code !== "spread_subjects" && days.includes(day)) || undefined}
              >
                <span>
                  {new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                    weekday: "short",
                    timeZone: "UTC",
                  }).format(new Date(Date.UTC(2024, 0, day)))}
                </span>
                {code === "spread_subjects" && (
                  <strong>
                    {t("priority.visual.limit", { value: Number(parameters.max_periods_per_day) })}
                  </strong>
                )}
              </li>
            ),
          )}
        </ol>
      )}
    </div>
  );
}
