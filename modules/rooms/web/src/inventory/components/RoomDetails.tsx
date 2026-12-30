import type { useRoomStudio } from "../hooks/useRoomStudio";

import {
  Badge,
  ContentColumns,
  NavigationButton,
  Panel,
  PanelHeader,
  patchRow,
  RecordDialog,
  RowActions,
  rowLabel,
  useQueryValue,
  useRemoveRecord,
  useTranslation,
  useWorkspaceRefresh,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { CalendarOff, Package, Users } from "lucide-react";
import { useState } from "react";

import { RoomCheck } from "../../availability/components/RoomCheck";
import { RoomEquipment } from "../../equipment/components/RoomEquipment";
import { RoomAssignments } from "./RoomAssignments";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  | "typeName"
  | "selected"
  | "setSelectedId"
  | "setEditor"
  | "section"
  | "setSection"
  | "getResource"
  | "confirm"
  | "locationFor"
>;

export function RoomDetails({ model, fromSearch }: { model: Model; fromSearch: boolean }) {
  const { t } = useTranslation("rooms");
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [origin] = useQueryValue("roomOrigin");
  const fromBuilding = !fromSearch && origin === "buildings";
  const refresh = useWorkspaceRefresh();
  const removeRecord = useRemoveRecord();
  const { typeName, selected, setSelectedId, setEditor, section, setSection, getResource } = model;
  if (!selected) return null;
  return (
    <section className="ui-stack">
      <Panel className="ui-stack room-details-summary">
        <PanelHeader
          variant="page"
          level="h2"
          title={rowLabel(selected)}
          description={model.locationFor(selected) ?? t("directory.unplaced")}
          actions={
            <>
              <NavigationButton
                size="default"
                onClick={() =>
                  setSelectedId("", {
                    section: "",
                    roomOrigin: "",
                    ...(fromBuilding ? { evidence: "buildings" } : {}),
                  })
                }
              >
                {t(
                  fromSearch
                    ? "finder.backToResults"
                    : fromBuilding
                      ? "directory.fromBuilding"
                      : "detail.back",
                )}
              </NavigationButton>
              <NavigationButton
                size="default"
                onClick={() =>
                  setSelectedId("", {
                    evidence: "room_distance_models",
                    origin: String(selected.id),
                    destination: "",
                    transferView: "times",
                  })
                }
              >
                {t("routes.jump")}
              </NavigationButton>
              <NavigationButton size="default" onClick={() => setLayoutOpen(true)}>
                {t("detail.location")}
              </NavigationButton>
              <RowActions
                label={rowLabel(selected)}
                primary={{ label: t("room.edit"), onClick: () => setEditor({ row: selected }) }}
                actions={[
                  {
                    label: t("room.remove"),
                    tone: "danger",
                    onClick: () =>
                      model.confirm({
                        title: t("room.removeTitle"),
                        description: t("room.removeDescription", { name: rowLabel(selected) }),
                        confirmLabel: t("room.remove"),
                        destructive: true,
                        feedback: "removed",
                        onConfirm: async () => {
                          await removeRecord(getResource("rooms"), selected);
                          setSelectedId("", { section: "" }, { replace: true });
                        },
                      }),
                  },
                ]}
              />
            </>
          }
        />
        <ValueGroup>
          <ValueText kind="code">{String(selected.code)}</ValueText>
          <ValueText kind="room">{typeName(selected.room_type_code)}</ValueText>
          <ValueText kind="group">
            {t("room.capacity", { count: Number(selected.capacity) })}
          </ValueText>
          <Badge kind="status" tone={selected.is_active === false ? "neutral" : "success"}>
            {t(selected.is_active === false ? "room.inactive" : "room.active")}
          </Badge>
        </ValueGroup>
        <ViewSwitcher
          label={t("detail.sections")}
          items={[
            { id: "availability", title: t("detail.availability"), icon: CalendarOff },
            { id: "groups", title: t("detail.groups"), icon: Users },
            { id: "equipment", title: t("equipment.title"), icon: Package },
          ]}
          value={section}
          onChange={setSection}
        />
      </Panel>
      {layoutOpen && (
        <RecordDialog
          title={t("detail.locationTitle")}
          description={t("detail.locationDescription")}
          editing
          initial={selected}
          fields={getResource("rooms").fields.filter((field) =>
            ["floor_id", "x", "y", "width", "height"].includes(field.name),
          )}
          onClose={() => setLayoutOpen(false)}
          onSave={async (values) => {
            await patchRow(getResource("rooms"), selected, values);
            await refresh();
            setLayoutOpen(false);
          }}
        />
      )}
      {section === "equipment" ? (
        <RoomEquipment roomId={String(selected.id)} />
      ) : section === "groups" ? (
        <RoomAssignments key={String(selected.id)} room={selected} groups />
      ) : (
        <ContentColumns layout="paired" key={String(selected.id)}>
          <RoomCheck room={selected} />
          <RoomAssignments room={selected} />
        </ContentColumns>
      )}
    </section>
  );
}
