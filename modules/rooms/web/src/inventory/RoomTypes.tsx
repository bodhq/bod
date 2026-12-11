import type { useRoomStudio } from "./useRoomStudio";

import { Badge, RecordRow, RowActions, removeRow, rowLabel, useTranslation } from "@bod/core";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "types" | "rooms" | "setTypeOpen" | "confirm" | "getResource" | "refresh"
>;
export function RoomTypes({ model }: { model: Model }) {
  const { t } = useTranslation("rooms");
  const { types, rooms, setTypeOpen, confirm, getResource, refresh } = model;
  return (
    <ul className="ui-plain-list">
      {types.map((type) => (
        <RecordRow
          key={String(type.code)}
          title={rowLabel(type)}
          metadata={
            <>
              <Badge kind="room">{String(type.code)}</Badge>
              <Badge kind="room">
                {t("types.count", {
                  count: rooms.filter((row) => row.room_type_code === type.code).length,
                })}
              </Badge>
            </>
          }
          actions={
            <RowActions
              label={rowLabel(type)}
              primary={{ label: t("types.edit"), onClick: () => setTypeOpen({ row: type }) }}
              actions={[
                {
                  label: t("types.remove"),
                  tone: "danger",
                  onClick: () =>
                    confirm({
                      title: t("types.removeTitle"),
                      description: t("types.removeDescription", { name: rowLabel(type) }),
                      confirmLabel: t("types.remove"),
                      destructive: true,
                      onConfirm: async () => {
                        await removeRow(getResource("room_types"), type);
                        await refresh();
                      },
                    }),
                },
              ]}
            />
          }
        />
      ))}
    </ul>
  );
}
