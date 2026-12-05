"use client";
import type { useAttendanceData } from "../hooks/useAttendanceData";

import { useId } from "react";

import { Input } from "@/core/ui/forms/Input";
import { ChildPicker } from "@/modules/school/components/ChildPicker";

type AttendanceScope = Pick<
  ReturnType<typeof useAttendanceData>,
  "parent" | "children" | "student" | "setStudent" | "period" | "rangeError" | "changePeriod"
>;

export function AttendancePeriodFields({
  attendance,
  disabled = false,
}: {
  attendance: AttendanceScope;
  disabled?: boolean;
}) {
  const { parent, children, student, setStudent, period, rangeError, changePeriod } = attendance;
  const errorId = useId();
  return (
    <fieldset disabled={disabled} className="personal-attendance-filter-fields">
      <legend className="sr-only">{parent ? "Dítě a období docházky" : "Období docházky"}</legend>
      {parent && <ChildPicker value={student} query={children} onChange={setStudent} />}
      <Input
        type="date"
        label="Docházka od"
        value={period.from}
        onChange={(event) => changePeriod("from", event.target.value)}
        aria-invalid={!!rangeError}
        aria-describedby={rangeError ? errorId : undefined}
      />
      <Input
        type="date"
        label="Docházka do"
        value={period.to}
        onChange={(event) => changePeriod("to", event.target.value)}
        aria-invalid={!!rangeError}
        aria-describedby={rangeError ? errorId : undefined}
      />
      {rangeError && (
        <p className="field-error" role="alert" id={errorId}>
          {rangeError}
        </p>
      )}
    </fieldset>
  );
}
