import { personIdFor, useAuthUser, usePermissions } from "@bod/core";
import { useState } from "react";

import { useClassbookChildren } from "../../workspace/hooks/useClassbookChildren";
import { attendancePeriodError, initialAttendancePeriod } from "../attendance";

export function useAttendanceScope(initialPeriod = initialAttendancePeriod) {
  const user = useAuthUser();
  const can = usePermissions();
  const { parent, children } = useClassbookChildren();
  const [selection, selectStudent] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("student") ?? ""),
  );
  const student = parent
    ? (children.data?.find((child) => child.student_id === selection)?.student_id ??
      (!selection ? (children.data?.[0]?.student_id ?? "") : ""))
    : (personIdFor(user) ?? "");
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
