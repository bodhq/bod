import type { Row } from "@bod/core";
import type { PreferenceCode } from "../options";

import { useTranslation } from "@bod/core";

import { dailyEndOverrides, dailyEndPriorities, dayName } from "../daily-ends";

type SummaryProps = {
  code: PreferenceCode;
  parameters: Row;
  roomName?: (id: string) => string;
};

// pro strucny prehled pravidla, upravy ponech ve formulari.
export function RuleSummary(props: SummaryProps) {
  const format = useRuleSummary();
  return format(props);
}

export function useRuleSummary() {
  const { t, i18n } = useTranslation("timetable");
  return ({ code, parameters, roomName }: SummaryProps) => {
    const baseSummary = preferenceSummary(code, parameters, {
      scope: (scope) =>
        t(
          scope === "teacher"
            ? "priority.scope.teacher"
            : scope === "student"
              ? "priority.scope.student"
              : "priority.scope.both",
        ),
      gaps: (count) => t("priority.summary.gaps", { count }),
      finish: (time) => t("priority.summary.finish", { time }),
      lunch: (duration, start, end) => t("priority.summary.lunch", { duration, start, end }),
      spread: (count, days) => t("priority.summary.spread", { count, days }),
      fallback: t(`priority.hint.${code}`),
      days: (days) =>
        days
          .map((day) =>
            new Intl.DateTimeFormat(i18n.resolvedLanguage, {
              weekday: "short",
              timeZone: "UTC",
            }).format(new Date(Date.UTC(2026, 0, 4 + day))),
          )
          .join(", "),
      window: (start, end) =>
        t("priority.summary.window", {
          start: start || t("priority.unbounded"),
          end: end || t("priority.unbounded"),
        }),
      distance: (value) => t("priority.summary.distance", { value }),
      room: (id) => roomName?.(id) ?? t("priority.selectedRoom"),
    });
    const summary =
      code === "avoid_late_ends"
        ? `${baseSummary}; ${t(parameters.penalty_mode === "quarter_hours" ? "priority.lateScoring.quarter_hours" : "priority.lateScoring.days")}`
        : code === "minimize_gaps" && Number(parameters.student_weight ?? 1) > 1
          ? `${baseSummary}; ${t("priority.studentGapImportance")}`
          : baseSummary;
    const overrides =
      code === "avoid_late_ends"
        ? Object.entries(dailyEndOverrides(parameters)).map(
            ([day, value]) =>
              `${dayName(Number(day), i18n.resolvedLanguage, "short")}: ${value === null ? t("priority.noEndPreference") : value.slice(0, 5)}`,
          )
        : [];
    if (code === "avoid_late_ends")
      for (const [day, weight] of Object.entries(dailyEndPriorities(parameters))) {
        if (weight > 1)
          overrides.push(
            t("priority.dayImportanceSummary", {
              day: dayName(Number(day), i18n.resolvedLanguage, "short"),
              weight,
            }),
          );
      }
    return code === "lunch_break"
      ? `${t(parameters.scope === "teacher" ? "priority.scope.teacher" : parameters.group_id ? "priority.scope.student" : "priority.allClasses")}: ${summary}`
      : overrides.length
        ? `${summary}; ${overrides.join("; ")}`
        : summary;
  };
}

function preferenceSummary(
  code: PreferenceCode,
  parameters: Row,
  labels: {
    scope: (scope: string) => string;
    gaps: (count: number) => string;
    finish: (time: string) => string;
    lunch: (duration: number, start: string, end: string) => string;
    spread: (count: number, days: number) => string;
    fallback: string;
    days: (days: number[]) => string;
    window: (start: string, end: string) => string;
    distance: (value: number) => string;
    room: (id: string) => string;
  },
) {
  const time = (key: string) => String(parameters[key] ?? "").slice(0, 5);
  if (code === "lunch_break")
    return labels.lunch(
      Number(parameters.duration_minutes),
      time("window_start"),
      time("window_end"),
    );
  if (code === "minimize_gaps")
    return `${labels.scope(String(parameters.scope))}: ${labels.gaps(Number(parameters.max_gaps))}`;
  if (code === "avoid_late_ends")
    return `${labels.scope(String(parameters.scope))}: ${labels.finish(time("latest_end"))}`;
  if (code === "spread_subjects")
    return labels.spread(
      Number(parameters.max_periods_per_day),
      Number(parameters.min_day_distance),
    );
  if (code === "minimize_transfers") return labels.scope(String(parameters.scope));
  if (code === "teacher_time" || code === "teaching_time")
    return `${labels.days((parameters.preferred_days ?? []) as number[])}: ${labels.window(time("earliest_start"), time("latest_end"))}`;
  if (code === "prefer_near_office")
    return `${labels.room(String(parameters.office_room_id))}, ${labels.distance(Number(parameters.max_distance))}`;
  if (code === "prefer_room") return labels.room(String(parameters.room_id));
  return labels.fallback;
}
