import type { Row } from "@bod/core";

import { ChoiceGroup, Select, useTranslation } from "@bod/core";

import { periodTime } from "../periods";

// pro vyber vyucovaci hodiny podle zvoneni, pro konkretni datum pouzij DatePicker.
export function PeriodPicker({
  slots,
  value,
  onChange,
  disabled,
  label,
  keepLabel,
  compact = false,
}: {
  slots: readonly Row[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label: string;
  keepLabel?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const periods = slots.map((slot) => {
    const time = periodTime(slot);
    return {
      value: String(slot.id),
      label: t("daily.slotTime", time),
      content: (
        <span className="grid">
          <strong>{t("suggestions.period", { position: time.position })}</strong>
          <span className="text-xs">{t("review.timeRange", time)}</span>
        </span>
      ),
    };
  });
  if (compact)
    return (
      <Select label={label} disabled={disabled} value={value} onValueChange={onChange}>
        {keepLabel && <option value="">{keepLabel}</option>}
        {periods.map((period) => (
          <option key={period.value} value={period.value}>
            {period.label}
          </option>
        ))}
      </Select>
    );
  return (
    <ChoiceGroup
      label={label}
      showLabel
      disabled={disabled}
      value={value}
      onChange={onChange}
      layout="grid"
      options={keepLabel ? [{ value: "", label: keepLabel }, ...periods] : periods}
    />
  );
}
