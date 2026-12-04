"use client";
import type { useRoomStudio } from "../hooks/useRoomStudio";

import { Pencil, Trash2 } from "lucide-react";

import { removeRow } from "@/core/records/api";
import { rowLabel } from "@/core/records/format";
import { Button } from "@/core/ui/actions/Button";
import { Badge } from "@/core/ui/feedback/Badge";
import { Panel } from "@/core/ui/layout/Panel";

type Model = Pick<
  ReturnType<typeof useRoomStudio>,
  "visible" | "typeName" | "setSelectedId" | "setEditor" | "confirm" | "getResource" | "refresh"
>;
export function RoomList({ model }: { model: Model }) {
  const { visible, typeName, setSelectedId, setEditor, confirm, getResource, refresh } = model;
  return (
    <ul className="ui-stack room-record-list">
      {visible.map((row) => (
        <Panel
          as="li"
          key={String(row.id)}
          padded={false}
          className="record-list-item room-record-card"
        >
          <div className="record-list-content">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Badge>{typeName(row.room_type_code)}</Badge>
                <h3 className="mt-1 font-semibold">{rowLabel(row)}</h3>
              </div>
              <Badge>{String(row.capacity)} míst</Badge>
            </div>
            <p className="flex flex-wrap items-center gap-2 text-sm text-(--color-muted-foreground)">
              <Badge tone={row.is_active === false ? "neutral" : "success"}>
                {row.is_active === false ? "Mimo provoz" : "Aktivní"}
              </Badge>
              <Badge>Kód {String(row.code)}</Badge>
            </p>
          </div>
          <div className="room-record-actions flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setSelectedId(String(row.id))}>
              Zobrazit detail
            </Button>
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Upravit učebnu ${rowLabel(row)}`}
              onClick={() => setEditor({ row })}
            >
              <Pencil size={15} /> Upravit
            </Button>
            <Button
              variant="destructive"
              size="sm"
              aria-label={`Odstranit učebnu ${rowLabel(row)}`}
              onClick={() =>
                confirm({
                  title: "Odstranit učebnu?",
                  description: `Odstraníte učebnu ${rowLabel(row)}. Pokud ji používá výuka, server odstranění odmítne.`,
                  confirmLabel: "Odstranit",
                  destructive: true,
                  onConfirm: async () => {
                    await removeRow(getResource("rooms"), row);
                    await refresh();
                  },
                })
              }
            >
              <Trash2 size={15} /> Odstranit
            </Button>
          </div>
        </Panel>
      ))}
    </ul>
  );
}
