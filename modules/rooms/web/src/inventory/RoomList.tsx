import type { useRoomStudio } from "./useRoomStudio";

import { Badge, RecordRow, RowActions, removeRow, rowLabel, useTranslation } from "@bod/core";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "visible" | "typeName" | "setSelectedId" | "setEditor" | "confirm" | "getResource" | "refresh"
>;
export function RoomList({ model }: { model: Model }) {
  const { t } = useTranslation("rooms");
  const { visible, typeName, setSelectedId, setEditor, confirm, getResource, refresh } = model;
  return (
    <ul className="ui-plain-list">
      {visible.map((row) => (
        <RecordRow
          key={String(row.id)}
          title={rowLabel(row)}
          metadata={
            <>
              <Badge kind="room">{String(row.code)}</Badge>
              <Badge kind="room">{typeName(row.room_type_code)}</Badge>
              <Badge kind="count">{t("room.capacity", { count: Number(row.capacity) })}</Badge>
              <Badge kind="status" tone={row.is_active === false ? "neutral" : "success"}>
                {t(row.is_active === false ? "room.inactive" : "room.active")}
              </Badge>
            </>
          }
          actions={
            <RowActions
              label={rowLabel(row)}
              primary={{ label: t("room.open"), onClick: () => setSelectedId(String(row.id)) }}
              actions={[
                { label: t("room.edit"), onClick: () => setEditor({ row }) },
                {
                  label: t("room.remove"),
                  tone: "danger",
                  onClick: () =>
                    confirm({
                      title: t("room.removeTitle"),
                      description: t("room.removeDescription", { name: rowLabel(row) }),
                      confirmLabel: t("room.remove"),
                      destructive: true,
                      onConfirm: async () => {
                        await removeRow(getResource("rooms"), row);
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
