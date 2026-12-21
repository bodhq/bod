import { personIdFor, useAuthUser, usePermissions } from "@bod/core";
import { useState } from "react";

import { useClassbookStudent } from "../../workspace/hooks/useClassbookChildren";
import { attendancePeriodError, initialAttendancePeriod } from "../attendance";

export function useAttendanceScope(initialPeriod = initialAttendancePeriod) {
  const user = useAuthUser();
  const can = usePermissions();
  const { parent, children, child, requested, setStudent } = useClassbookStudent();
  const student = parent ? (child?.student_id ?? "") : (personIdFor(user) ?? "");
  const [period, setPeriod] = useState(initialPeriod);
  const rangeError = attendancePeriodError(period.from, period.to);
  return {
    user,
    can,
    parent,
    children,
    student,
    studentName: child?.name,
    childValue: student || requested,
    period,
    rangeError,
    setStudent,
    setPeriod: (next: typeof period) => setPeriod(next),
  };
}
