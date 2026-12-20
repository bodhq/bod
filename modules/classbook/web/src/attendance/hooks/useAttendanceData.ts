import { addDays, schoolDay, today, workspaceKey } from "@bod/core";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { initialAttendancePeriod } from "../attendance";
import { getAttendanceView } from "../attendance-api";
import { useAttendanceScope } from "./useAttendanceScope";

export function attendanceOptions(student: string, from: string, to: string, requests: boolean) {
  return queryOptions({
    queryKey: [...workspaceKey, "attendance", student, from, to, requests],
    queryFn: ({ signal }) =>
      getAttendanceView(student, { from, to: addDays(to, 1) }, { requests }, signal),
  });
}

export function useAttendanceData(initialPeriod = initialAttendancePeriod) {
  const scope = useAttendanceScope(initialPeriod);
  const { student, period, rangeError, can } = scope;
  const requests = can("attendance.request");
  const enabled = !!student && can("classbook.read") && !rangeError;
  const query = useQuery({
    ...attendanceOptions(student, period.from, period.to, requests),
    enabled,
  });
  const records = useMemo(
    () =>
      [...(query.data ?? [])].sort(
        (a, b) =>
          Date.parse(a.starts_at ?? "1970-01-01") - Date.parse(b.starts_at ?? "1970-01-01") ||
          a.id.localeCompare(b.id),
      ),
    [query.data],
  );
  const day = today();
  const suggest =
    enabled &&
    requests &&
    query.isSuccess &&
    period.from === day &&
    period.to === day &&
    !records.some((row) => row.can_request_excuse);
  const recent = useQuery({
    ...attendanceOptions(student, addDays(day, -29), addDays(day, -1), requests),
    enabled: suggest,
  });
  // navrh dne nikdy sam nerozsiri vyber o jine hodiny
  const days = new Map<string, number>();
  for (const row of suggest ? (recent.data ?? []) : []) {
    if (!row.can_request_excuse || !row.starts_at) continue;
    const date = schoolDay(row.starts_at);
    days.set(date, (days.get(date) ?? 0) + 1);
  }
  return {
    ...scope,
    query,
    records,
    recent,
    suggest,
    availableDays: [...days].sort(([a], [b]) => b.localeCompare(a)),
  };
}
