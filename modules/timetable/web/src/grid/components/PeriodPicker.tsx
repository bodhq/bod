import type { Row } from "@bod/core";

import { ChoiceGroup, useTranslation } from "@bod/core";

import { periodTime } from "../periods";

// pro vyber vyucovaci hodiny podle zvoneni, pro konkretni datum pouzij DatePicker.
export function PeriodPicker({
  slots,
  value,
  onChange,
  disabled,
  label,
  keepLabel,
}: {
  slots: readonly Row[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label: string;
  keepLabel?: string;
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
