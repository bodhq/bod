import type { Row } from "@bod/core";

import { ChoiceGroup, useTranslation } from "@bod/core";

import { weekdays } from "../../../grid/names";

export function PlacementTime({
  day,
  slotId,
  slots,
  disabled,
  onDay,
  onSlot,
}: {
  day: string;
  slotId: string;
  slots: Row[];
  disabled?: boolean;
  onDay: (day: string) => void;
  onSlot: (id: string) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const shortDay = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: "short",
    timeZone: "UTC",
  });
  return (
    <div className="ui-stack gap-2">
      <ChoiceGroup
        label={t("placement.day")}
        showLabel
        disabled={disabled}
        value={day}
        onChange={onDay}
        options={weekdays().map((label, index) => ({
          label,
          value: String(index + 1),
          content: shortDay.format(new Date(Date.UTC(2024, 0, index + 1))),
        }))}
      />
      <ChoiceGroup
        label={t("placement.period")}
        showLabel
        disabled={disabled}
        value={slotId}
        onChange={onSlot}
        layout="grid"
        options={slots.map((slot) => {
          const position = Number(slot.position);
          const from = String(slot.start_time).slice(0, 5);
          const to = String(slot.end_time).slice(0, 5);
          return {
            value: String(slot.id),
            label: t("placement.slot", { position, from, to }),
            content: (
              <span className="grid">
                <strong>{t("suggestions.period", { position })}</strong>
                <span className="text-xs">{t("review.timeRange", { from, to })}</span>
              </span>
            ),
          };
        })}
      />
    </div>
  );
}
