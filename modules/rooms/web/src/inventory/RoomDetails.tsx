import type { useRoomStudio } from "./useRoomStudio";

import {
  Button,
  Panel,
  PanelHeader,
  patchRow,
  RecordDialog,
  ResourceManager,
  rowLabel,
  useTranslation,
  useWorkspaceRefresh,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { CalendarOff, Package, Users } from "lucide-react";
import { useState } from "react";

import { RoomEquipment } from "../equipment/RoomEquipment";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "typeName" | "selected" | "setSelectedId" | "setEditor" | "section" | "setSection" | "getResource"
>;
export function RoomDetails({ model }: { model: Model }) {
  const { t } = useTranslation("rooms");
  const [layoutOpen, setLayoutOpen] = useState(false);
  const refresh = useWorkspaceRefresh();
  const { typeName, selected, setSelectedId, setEditor, section, setSection, getResource } = model;
  if (!selected) return null;
  return (
    <section className="ui-stack">
      <Panel className="ui-stack room-details-summary">
        <PanelHeader
          level="h2"
          title={rowLabel(selected)}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setSelectedId("")}>
                {t("detail.back")}
              </Button>
              <Button variant="secondary" onClick={() => setLayoutOpen(true)}>
                {t("detail.location")}
              </Button>
              <Button onClick={() => setEditor({ row: selected })}>{t("room.edit")}</Button>
            </div>
          }
        />
        <ValueGroup>
          <ValueText>{String(selected.code)}</ValueText>
          <ValueText>{typeName(selected.room_type_code)}</ValueText>
          <ValueText>{t("room.capacity", { count: Number(selected.capacity) })}</ValueText>
          <ValueText tone={selected.is_active === false ? "neutral" : "success"}>
            {t(selected.is_active === false ? "room.inactive" : "room.active")}
          </ValueText>
        </ValueGroup>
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
      {section === "equipment" ? (
        <RoomEquipment roomId={String(selected.id)} />
      ) : (
        <ResourceManager
          key={`${selected.id}:${section}`}
          resource={getResource(
            section === "availability" ? "room_unavailability" : "group_home_rooms",
          )}
          bound={{ room_id: selected.id }}
          createLabel={t(section === "availability" ? "detail.addUnavailable" : "detail.addGroup")}
        />
      )}
    </section>
  );
}
