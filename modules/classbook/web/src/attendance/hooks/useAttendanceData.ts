import { addDays, useAuthUser, usePermissions, workspaceKey } from "@bod/core";
import { useChildren } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { attendancePeriodError, initialAttendancePeriod } from "../attendance";
import { getAttendanceView } from "../attendance-api";

// spolecny zdroj dochazky; prehled a omluvenka maji samostatny stav
export function useAttendanceData(initialPeriod = initialAttendancePeriod) {
  const user = useAuthUser();
  const can = usePermissions();
  const { parent, children } = useChildren();
  const [selection, selectStudent] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("student") ?? ""),
  );
  const student = parent
    ? (children.data?.find((child) => child.student_id === selection)?.student_id ??
      children.data?.[0]?.student_id ??
      "")
    : (user?.id ?? "");
  const studentName = parent
    ? children.data?.find((child) => child.student_id === student)?.name
    : undefined;
  const [period, setPeriod] = useState(initialPeriod);
  const rangeError = attendancePeriodError(period.from, period.to);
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
  return {
    user,
    can,
    parent,
    children,
    student,
    studentName,
    period,
    rangeError,
    query,
    records,
    setStudent: (id: string) => selectStudent(id),
    setPeriod: (next: typeof period) => setPeriod(next),
  };
}
