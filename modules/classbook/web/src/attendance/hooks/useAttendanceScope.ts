import { useAuthUser, usePermissions } from "@bod/core";
import { useChildren } from "@bod/school";
import { useState } from "react";

import { attendancePeriodError, initialAttendancePeriod } from "../attendance";

export function useAttendanceScope(initialPeriod = initialAttendancePeriod) {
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
  return {
    user,
    can,
    parent,
    children,
    student,
    studentName,
    period,
    rangeError,
    setStudent: (id: string) => selectStudent(id),
    setPeriod: (next: typeof period) => setPeriod(next),
  };
}
