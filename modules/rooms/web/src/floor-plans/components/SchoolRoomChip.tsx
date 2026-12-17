import type { RoomsRead } from "@bod/api-client/types.gen";

import {
  i18n as moduleI18n,
  SelectionButton,
  useTranslation as useModuleTranslation,
} from "@bod/core";

export function SchoolRoomChip({
  room,
  selected,
  disabled,
  onSelect,
}: {
  room: RoomsRead;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  useModuleTranslation("rooms");
  return (
    <SelectionButton
      className="school-room-chip"
      contentClassName="min-w-0"
      data-room={room.id}
      aria-label={moduleI18n.t("rooms:copy.room2", {
        value0: room.code,
        value1: room.name ? `, ${room.name}` : "",
      })}
      title={room.name || room.code}
      selected={selected}
      disabled={disabled}
      onClick={onSelect}
      draggable={!disabled}
      onDragStart={(event) => {
        event.dataTransfer.setData("application/x-bod-school-room", room.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      <span className="school-room-chip-label">
        <strong>{room.code}</strong>
      </span>
    </SelectionButton>
  );
}
