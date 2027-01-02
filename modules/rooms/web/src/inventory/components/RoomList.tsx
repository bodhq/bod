import type { RoomAvailabilityRead } from "@bod/api-client";
import type { Row } from "@bod/core";
import type { ReactNode } from "react";
import type { useRoomStudio } from "../hooks/useRoomStudio";

import {
  Badge,
  ItemTitle,
  NavigationButton,
  Panel,
  PanelHeader,
  rowLabel,
  Stack,
  Tooltip,
  useTranslation,
} from "@bod/core";
import { Building2, ChevronRight, DoorOpen, Users } from "lucide-react";
import { useState } from "react";

import { roomReason } from "../../i18n/availability";

type Model = Pick<ReturnType<typeof useRoomStudio>, "typeName" | "setSelectedId" | "directory"> & {
  results?: Map<string, RoomAvailabilityRead>;
  reserve?: (id: string) => ReactNode;
};

type Floor = Model["directory"][number]["floors"][number];

function footprint(room: Row, floor: Floor) {
  if (
    room.x == null ||
    room.y == null ||
    !room.width ||
    !room.height ||
    !floor.width ||
    !floor.height
  )
    return;
  const x = Number(room.x),
    y = Number(room.y),
    width = Number(room.width),
    height = Number(room.height);
  if (
    x < 0 ||
    y < 0 ||
    width <= 0 ||
    height <= 0 ||
    x + width > floor.width ||
    y + height > floor.height
  )
    return;
  return {
    left: `${(x / floor.width) * 100}%`,
    top: `${(y / floor.height) * 100}%`,
    width: `${(width / floor.width) * 100}%`,
    height: `${(height / floor.height) * 100}%`,
  };
}

export function RoomIdentity({ room, name }: { room: Row; name: string }) {
  const { t } = useTranslation("rooms");
  const seats = t("room.capacity", { count: Number(room.capacity) });
  return (
    <>
      <span className="room-identity">
        <strong>{String(room.code)}</strong>
        {name && <span>{name}</span>}
        {room.is_active === false && (
          <Badge kind="status" tone="neutral">
            {t("directory.inactive")}
          </Badge>
        )}
      </span>
      <Tooltip label={seats}>
        <span className="room-seats">
          <Users size={16} aria-hidden="true" />
          {String(room.capacity)}
        </span>
      </Tooltip>
      <ChevronRight size={16} aria-hidden="true" />
    </>
  );
}

function FloorDirectory({ floor, model }: { floor: Floor; model: Model }) {
  const { t } = useTranslation("rooms");
  const [highlight, setHighlight] = useState<Row | null>(null);
  const placed = floor.rooms.flatMap((room) => {
    const style = footprint(room, floor);
    return style ? [{ room, style }] : [];
  });
  const open = (row: Row) => model.setSelectedId(String(row.id), { section: "", roomOrigin: "" });
  const events = (row: Row) => ({
    onMouseEnter: () => setHighlight(row),
    onFocus: () => setHighlight(row),
    onMouseLeave: () => setHighlight(null),
    onBlur: () => setHighlight(null),
    onClick: () => open(row),
  });
  return (
    <section className="room-floor" aria-label={floor.name || undefined}>
      {floor.name && <ItemTitle group>{floor.name}</ItemTitle>}
      <div className="room-floor-layout" data-map={!!placed.length || undefined}>
        {placed.length > 0 && (
          <figure
            className="room-floor-map"
            aria-label={t("directory.plan", { floor: floor.name })}
            style={{ aspectRatio: String(floor.width / floor.height) }}
          >
            {placed.map(({ room, style }) => {
              const match = floor.matches.includes(room);
              return (
                <div
                  key={String(room.id)}
                  className="room-footprint"
                  data-match={match || undefined}
                  data-highlight={highlight === room || undefined}
                  style={style}
                >
                  {match && (
                    <NavigationButton
                      size="default"
                      aria-label={t("directory.open", {
                        room: [room.code, room.name].filter(Boolean).join(", "),
                      })}
                      title={rowLabel(room)}
                      {...events(room)}
                    >
                      <span className="room-map-code">{String(room.code)}</span>
                    </NavigationButton>
                  )}
                </div>
              );
            })}
          </figure>
        )}
        <ul className="room-directory">
          {floor.matches.map((room) => {
            const result = model.results?.get(String(room.id));
            const name = String(room.name || model.typeName(room.room_type_code));
            const seats = t("room.capacity", { count: Number(room.capacity) });

            return (
              <li key={String(room.id)} data-highlight={highlight === room || undefined}>
                <NavigationButton size="default" aria-description={seats} {...events(room)}>
                  <RoomIdentity room={room} name={name} />
                </NavigationButton>
                {result && (
                  <div className="room-slot">
                    <Badge
                      kind="status"
                      tone={
                        result.status === "available"
                          ? "success"
                          : result.status === "occupied"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {t(`finder.${result.status}`)}
                    </Badge>
                    {result.reasons.map((reason) => (
                      <span key={reason}>{t(roomReason(reason))}</span>
                    ))}
                    {result.room_type_name && !name.startsWith(result.room_type_name) && (
                      <span>{result.room_type_name}</span>
                    )}
                    {result.equipment.map((item) => (
                      <span key={item.code}>
                        {t("finder.equipmentValue", { name: item.name, count: item.quantity })}
                      </span>
                    ))}
                    {result.status === "available" && model.reserve?.(result.id)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

// pro seznam mistnosti ve vybrane budove, pro budovy pouzij BuildingSelector.
export function RoomList({ model }: { model: Model }) {
  const { t } = useTranslation("rooms");
  return (
    <Stack>
      {model.directory.map((area) => (
        <Panel surface="card" className="room-building" key={area.id}>
          <PanelHeader
            title={area.name}
            icon={area.code ? <Building2 aria-hidden="true" /> : <DoorOpen aria-hidden="true" />}
            description={
              area.code
                ? t("types.count", {
                    count: area.floors.reduce((sum, floor) => sum + floor.matches.length, 0),
                  })
                : undefined
            }
          />
          {area.floors.map((floor) => (
            <FloorDirectory key={floor.id} floor={floor} model={model} />
          ))}
        </Panel>
      ))}
    </Stack>
  );
}
