import type { RoomConnectionsRead, RoomsRead } from "@bod/api-client/types.gen";

import {
  Button,
  EmptyState,
  Input,
  RecordRow,
  Select,
  searchText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { displayCost, pairKey, roomOption } from "../connections";

// zobrazeni ulozenych hodnot, upravy patri do TransferSetup
export function TransferDetails({
  rooms,
  connections,
  onEdit,
}: {
  rooms: RoomsRead[];
  connections: RoomConnectionsRead[];
  onEdit?: (roomId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [originId, setOriginId] = useState(rooms[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const origin = rooms.find((room) => room.id === originId) ?? rooms[0];
  if (!origin) return null;
  const index = new Map(connections.map((edge) => [pairKey(edge), edge.relative_cost]));
  const targets = rooms.filter(
    (room) => room.id !== origin.id && searchText(roomOption(room)).includes(searchText(search)),
  );
  const costLabel = (cost: string | undefined) =>
    cost === undefined ? t("transfers.unset") : displayCost(cost);
  return (
    <div className="ui-stack transfer-details">
      <div className="ui-form-grid" data-layout="filters">
        <Select
          label={t("transfers.origin")}
          value={origin.id}
          onValueChange={(value) => setOriginId(value)}
        >
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {roomOption(room)}
            </option>
          ))}
        </Select>
        <Input
          label={t("transfers.target")}
          placeholder={t("overview.searchHint")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {onEdit && (
          <Button variant="secondary" onClick={() => onEdit(origin.id)}>
            {t("transfers.editExceptions")}
          </Button>
        )}
      </div>
      <ul className="ui-plain-list" aria-label={t("transfers.savedFrom", { code: origin.code })}>
        {targets.map((room) => {
          const forward = index.get(`${origin.id}/${room.id}`);
          const reverse = index.get(`${room.id}/${origin.id}`);
          return (
            <RecordRow
              key={room.id}
              title={roomOption(room)}
              metadata={
                <>
                  <ValueText tone={forward === undefined ? "warning" : "neutral"}>
                    {t("transfers.forward", { cost: costLabel(forward) })}
                  </ValueText>
                  <ValueText tone={reverse === undefined ? "warning" : "neutral"}>
                    {t("transfers.reverse", { cost: costLabel(reverse) })}
                  </ValueText>
                </>
              }
            />
          );
        })}
      </ul>
      {!targets.length && <EmptyState title={t("overview.noMatch")} />}
    </div>
  );
}
