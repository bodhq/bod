import type { LunchInterval } from "@bod/api-client";

import { useTranslation } from "@bod/core";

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
  const unique = [
    ...new Map(rows.map((row) => [`${row.status}:${row.starts_at}:${row.ends_at}`, row])).values(),
  ];
  return unique;
}

export function ScheduleLunch({ intervals }: { intervals: LunchInterval[] }) {
  const { t } = useTranslation("timetable");
  if (!intervals.length) return null;
  return (
    <div className="ui-stack gap-1">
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
    </div>
  );
}
