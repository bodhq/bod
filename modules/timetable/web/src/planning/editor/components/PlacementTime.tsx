import type { Row } from "@bod/core";

import { ChoiceGroup, Stack, useTranslation } from "@bod/core";

import { PeriodPicker } from "../../../grid/components/PeriodPicker";
import { weekdays } from "../../../grid/names";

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
  return (
    <Stack spacing="related">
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
      <PeriodPicker
        label={t("placement.period")}
        slots={slots}
        value={slotId}
        onChange={onSlot}
        disabled={disabled}
      />
    </Stack>
  );
}
