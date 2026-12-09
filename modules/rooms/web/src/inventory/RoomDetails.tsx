import type { useRoomStudio } from "./useRoomStudio";

import {
  Badge,
  BadgeGroup,
  Button,
  Panel,
  PanelHeader,
  patchRow,
  RecordDialog,
  ResourceManager,
  rowLabel,
  useTranslation,
  useWorkspaceRefresh,
  ViewSwitcher,
} from "@bod/core";
import { CalendarOff, Users } from "lucide-react";
import { useState } from "react";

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
        <BadgeGroup>
          <Badge kind="room">{String(selected.code)}</Badge>
          <Badge kind="room">{typeName(selected.room_type_code)}</Badge>
          <Badge kind="count">{t("room.capacity", { count: Number(selected.capacity) })}</Badge>
          <Badge kind="status" tone={selected.is_active === false ? "neutral" : "success"}>
            {t(selected.is_active === false ? "room.inactive" : "room.active")}
          </Badge>
        </BadgeGroup>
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
        ]}
        value={section}
        onChange={setSection}
      />
      <ResourceManager
        key={`${selected.id}:${section}`}
        resource={getResource(
          section === "availability" ? "room_unavailability" : "group_home_rooms",
        )}
        bound={{ room_id: selected.id }}
        createLabel={t(section === "availability" ? "detail.addUnavailable" : "detail.addGroup")}
      />
    </section>
  );
}
