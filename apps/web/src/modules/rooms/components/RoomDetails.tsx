"use client";

import type { useRoomStudio } from "../hooks/useRoomStudio";

import { CalendarOff, Users } from "lucide-react";
import { useState } from "react";

import { patchRow } from "@/core/records/api";
import { RecordDialog } from "@/core/records/components/RecordDialog";
import { ResourceManager } from "@/core/records/components/ResourceManager";
import { rowLabel } from "@/core/records/format";
import { useWorkspaceRefresh } from "@/core/records/hooks";
import { Button } from "@/core/ui/actions/Button";
import { Badge } from "@/core/ui/feedback/Badge";
import { PageHeader } from "@/core/ui/layout/Page";
import { Panel } from "@/core/ui/layout/Panel";
import { ViewSwitcher } from "@/core/ui/navigation/ViewSwitcher";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "typeName" | "selected" | "setSelectedId" | "setEditor" | "section" | "setSection" | "getResource"
>;
export function RoomDetails({ model }: { model: Model }) {
  const [layoutOpen, setLayoutOpen] = useState(false);
  const refresh = useWorkspaceRefresh();
  const { typeName, selected, setSelectedId, setEditor, section, setSection, getResource } = model;
  if (!selected) return null;
  return (
    <section className="ui-stack">
      <Panel padded={false} className="ui-stack p-4 room-details-summary">
        <PageHeader
          compact
          showBreadcrumbs={false}
          showAppActions={false}
          level="h2"
          title={rowLabel(selected)}
          description={`${typeName(selected.room_type_code)}, ${String(selected.capacity)} míst`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => setSelectedId("")}>
                ← Zpět na učebny
              </Button>
              <Button variant="outline" onClick={() => setLayoutOpen(true)}>
                Umístění v budově
              </Button>
              <Button onClick={() => setEditor({ row: selected })}>Upravit údaje</Button>
            </div>
          }
        />
        {selected.is_active === false && <Badge>Mimo provoz</Badge>}
      </Panel>
      {layoutOpen && (
        <RecordDialog
          title="Umístění učebny v budově"
          description="Vyberte sdílené patro a polohu učebny v jeho plánu. Pro odebrání umístění vymažte patro i rozměry."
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
        label="Obsah učebny"
        items={[
          { id: "availability", title: "Dostupnost v čase", icon: CalendarOff },
          { id: "groups", title: "Kmenové skupiny", icon: Users },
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
        createLabel={section === "availability" ? "Přidat nedostupnost" : "Přiřadit skupinu"}
      />
    </section>
  );
}
