import type { useAttendanceData } from "../hooks/useAttendanceData";

import { DateRangePicker } from "@bod/core";
import { ChildPicker } from "@bod/school";

type AttendanceScope = Pick<
  ReturnType<typeof useAttendanceData>,
  "parent" | "children" | "student" | "setStudent" | "period" | "rangeError" | "setPeriod"
>;

export function AttendancePeriodFields({
  attendance,
  disabled = false,
  label,
}: {
  attendance: AttendanceScope;
  disabled?: boolean;
  label?: string;
}) {
  const { parent, children, student, setStudent, period, rangeError, setPeriod } = attendance;
  return (
    <fieldset disabled={disabled} className="personal-attendance-filter-fields">
      <legend className="sr-only">{parent ? "Dítě a období docházky" : "Období docházky"}</legend>
      {parent && <ChildPicker value={student} query={children} onChange={setStudent} />}
      <DateRangePicker
        label={label}
        value={period}
        onChange={setPeriod}
        disabled={disabled}
        error={rangeError || undefined}
        presets
      />
    </fieldset>
  );
}
