import type { useRoomStudio } from "../hooks/useRoomStudio";

import { Badge, Button, Panel, PanelHeader, removeRow, rowLabel } from "@bod/core";

import { roomCount } from "../connections";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "types" | "rooms" | "setTypeOpen" | "confirm" | "getResource" | "refresh"
>;
export function RoomTypes({ model }: { model: Model }) {
  const { types, rooms, setTypeOpen, confirm, getResource, refresh } = model;
  return (
    <div className="ui-stack">
      {types.map((roomType) => (
        <Panel key={String(roomType.code)} className="ui-stack">
          <PanelHeader
            title={rowLabel(roomType)}
            level="h3"
            eyebrow={String(roomType.code)}
            actions={
              <>
                <Badge>
                  {roomCount(rooms.filter((row) => row.room_type_code === roomType.code).length)}
                </Badge>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setTypeOpen({ row: roomType })}
                  >
                    Upravit typ
                  </Button>
                  <Button
                    tone="danger"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      confirm({
                        title: "Odstranit typ učebny?",
                        description: `Odstraníte typ ${rowLabel(roomType)}. Používaný typ server odmítne odstranit.`,
                        confirmLabel: "Odstranit typ",
                        destructive: true,
                        onConfirm: async () => {
                          await removeRow(getResource("room_types"), roomType);
                          await refresh();
                        },
                      })
                    }
                  >
                    Odstranit typ
                  </Button>
                </div>
              </>
            }
          />
        </Panel>
      ))}
    </div>
  );
}
