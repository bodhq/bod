import type { Row } from "@bod/core";
import type { PlanningContext } from "../validation";

import { Input, Select, useTranslation } from "@bod/core";

import { usePlacementRooms } from "../hooks/usePlacementRooms";

export function PlacementRoomSelect({
  entry,
  entries,
  assignments,
  context,
  available,
  disabled,
  label,
  onChange,
}: {
  entry: Row;
  entries: Row[];
  assignments: Row[];
  context: PlanningContext;
  available: boolean;
  disabled: boolean;
  label?: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const options = usePlacementRooms(entry, entries, assignments, context);
  return available ? (
    <Select
      searchable
      label={label ?? t("studio.room")}
      description={t("placement.roomOrderHint")}
      value={String(entry.room_id ?? "")}
      disabled={disabled}
      onValueChange={onChange}
    >
      <option value="">{t("studio.noRoom")}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </Select>
  ) : (
    <Input
      label={label ?? t("studio.room")}
      description={t("placement.roomUnavailable")}
      value={String(entry.room_id ?? "")}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
