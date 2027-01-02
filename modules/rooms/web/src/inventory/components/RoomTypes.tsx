import type { useRoomStudio } from "../hooks/useRoomStudio";

import {
  RecordRow,
  RowActions,
  rowLabel,
  useRemoveRecord,
  useTranslation,
  ValueText,
} from "@bod/core";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "types" | "rooms" | "setTypeOpen" | "confirm" | "getResource"
>;

export function RoomTypes({ model }: { model: Model }) {
  const { t } = useTranslation("rooms");
  const { types, rooms, setTypeOpen, confirm, getResource } = model;
  const removeRecord = useRemoveRecord();
  return (
    <ul className="ui-plain-list">
      {types.map((type) => (
        <RecordRow
          key={String(type.code)}
          title={rowLabel(type)}
          metadata={
            <>
              <ValueText kind="room">{String(type.code)}</ValueText>
              <ValueText>
                {t("types.count", {
                  count: rooms.filter((row) => row.room_type_code === type.code).length,
                })}
              </ValueText>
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
                      feedback: "removed",
                      onConfirm: () => removeRecord(getResource("room_types"), type),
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
