import type { ReactNode } from "react";
import type { useAttendanceData } from "../hooks/useAttendanceData";

import { DateRangePicker, FormGrid, useTranslation } from "@bod/core";
import { ChildPicker } from "@bod/school";

type AttendanceScope = Pick<
  ReturnType<typeof useAttendanceData>,
  "parent" | "children" | "childValue" | "setStudent" | "period" | "rangeError" | "setPeriod"
>;

// pro obdobi dochazky, nezamenuj s terminem omluvy.
export function AttendancePeriodFields({
  attendance,
  disabled = false,
  label,
  children: controls,
}: {
  attendance: AttendanceScope;
  disabled?: boolean;
  label?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation("classbook");
  const { parent, children, childValue, setStudent, period, rangeError, setPeriod } = attendance;
  return (
    <FormGrid as="fieldset" disabled={disabled} layout="filters">
      <legend className="sr-only">{t(parent ? "filters.childPeriod" : "filters.period")}</legend>
      {parent && (
        <ChildPicker
          disabled={disabled}
          value={childValue}
          query={children}
          onChange={setStudent}
        />
      )}
      <DateRangePicker
        label={label}
        value={period}
        onChange={setPeriod}
        disabled={disabled}
        error={rangeError || undefined}
        presets
      />
      {controls}
    </FormGrid>
  );
}
