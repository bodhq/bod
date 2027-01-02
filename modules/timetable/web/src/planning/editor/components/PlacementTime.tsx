import type { Row } from "@bod/core";

import { ChoiceGroup, Select, standaloneLabel, useContainerMatch, useTranslation } from "@bod/core";
import { useRef } from "react";

import { PeriodPicker } from "../../../grid/components/PeriodPicker";
import { weekdays } from "../../../grid/names";

const fitsWeek = (rem: number) => rem * 22;

// pro termin umisteni hodiny, pro ucebnu pouzij PlacementRoomSelect.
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
  const ref = useRef<HTMLDivElement>(null);
  const expanded = useContainerMatch(ref, fitsWeek, "viewport");
  return (
    <div ref={ref} className="ui-stack" data-spacing="related">
      {expanded ? (
        <ChoiceGroup
          label={t("placement.day")}
          showLabel
          disabled={disabled}
          value={day}
          onChange={onDay}
          options={weekdays().map((label, index) => ({
            label: standaloneLabel(label, i18n.language),
            value: String(index + 1),
            content: standaloneLabel(
              shortDay.format(new Date(Date.UTC(2024, 0, index + 1))),
              i18n.language,
            ),
          }))}
        />
      ) : (
        <Select label={t("placement.day")} value={day} disabled={disabled} onValueChange={onDay}>
          {weekdays().map((label, index) => (
            <option key={label} value={String(index + 1)}>
              {standaloneLabel(label, i18n.language)}
            </option>
          ))}
        </Select>
      )}
      <PeriodPicker
        compact={!expanded}
        label={t("placement.period")}
        slots={slots}
        value={slotId}
        onChange={onSlot}
        disabled={disabled}
      />
    </div>
  );
}
