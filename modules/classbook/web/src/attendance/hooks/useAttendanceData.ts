import { addDays, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { initialAttendancePeriod } from "../attendance";
import { getAttendanceView } from "../attendance-api";
import { useAttendanceScope } from "./useAttendanceScope";

// spolecny zdroj dochazky; prehled a omluvenka maji samostatny stav
export function useAttendanceData(initialPeriod = initialAttendancePeriod) {
  const scope = useAttendanceScope(initialPeriod);
  const { student, period, rangeError, can } = scope;
  const query = useQuery({
    queryKey: [...workspaceKey, "attendance", student, period.from, period.to],
    queryFn: ({ signal }) =>
      getAttendanceView(
        student,
        { from: period.from, to: addDays(period.to, 1) },
        { schedule: can("timetable.read"), requests: can("attendance.request") },
        signal,
      ),
    enabled: !!student && can("classbook.read") && !rangeError,
  });
  const records = [...(query.data ?? [])].sort(
    (a, b) =>
      Date.parse(b.starts_at ?? "1970-01-01") - Date.parse(a.starts_at ?? "1970-01-01") ||
      a.id.localeCompare(b.id),
  );
  return { ...scope, query, records };
}
