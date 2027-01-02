import type { EquipmentRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Select,
  Textarea,
  useAuthStore,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { roomLimits } from "../../workspace/limits";
import { useEquipmentActions, useEquipmentTypes, useRoomEquipment } from "../api";
import { EquipmentTypes } from "./EquipmentTypes";

export function RoomEquipment({ roomId }: { roomId: string }) {
  const session = useAuthStore((state) => state.sessionVersion);
  return <EquipmentPanel key={JSON.stringify([session, roomId])} roomId={roomId} />;
}

function EquipmentPanel({ roomId }: { roomId: string }) {
  const { t } = useTranslation("rooms");
  const types = useEquipmentTypes();
  const list = useRoomEquipment(roomId);
  const [editing, setEditing] = useState<{ row?: EquipmentRead; remove?: boolean } | null>(null);
  const [catalogue, setCatalogue] = useState(false);
  return (
    <Panel>
      <PanelHeader title={t("equipment.title")} description={t("equipment.hint")} />
      <PanelToolbar>
        <Button variant="secondary" onClick={() => setCatalogue(true)}>
          {t("equipment.types")}
        </Button>
        <Button
          disabled={list.isError || types.isError || !types.data?.some((type) => type.is_active)}
          onClick={() => setEditing({})}
        >
          {t("equipment.add")}
        </Button>
      </PanelToolbar>
      {types.isPending || list.isPending ? (
        <LoadingState />
      ) : types.isError || list.isError ? (
        <ErrorState
          error={types.error ?? list.error}
          onRetry={() => {
            void types.refetch();
            void list.refetch();
          }}
        />
      ) : !list.data?.length ? (
        <EmptyState title={t("equipment.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {list.data.map((row) => (
            <RecordRow
              key={row.equipment_code}
              title={
                types.data.find((type) => type.code === row.equipment_code)?.name ??
                row.equipment_code
              }
              actions={
                <>
                  <Button variant="secondary" onClick={() => setEditing({ row })}>
                    {t("equipment.edit")}
                  </Button>
                  <Button
                    variant="secondary"
                    tone="danger"
                    onClick={() => setEditing({ row, remove: true })}
                  >
                    {t("equipment.remove")}
                  </Button>
                </>
              }
            >
              <p>{t("equipment.quantityValue", { count: row.quantity })}</p>
            </RecordRow>
          ))}
        </ul>
      )}
      <LoadMore {...list.continuation} />
      {catalogue && <EquipmentTypes onClose={() => setCatalogue(false)} />}
      {editing && !list.isError && !types.isError && (
        <EquipmentForm
          roomId={roomId}
          types={types.data ?? []}
          existing={editing.row}
          remove={editing.remove}
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  );
}

function EquipmentForm({
  roomId,
  types,
  existing,
  remove = false,
  onClose,
}: {
  roomId: string;
  types: { code: string; name: string; is_active: boolean }[];
  existing?: EquipmentRead;
  remove?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const actions = useEquipmentActions();
  const [v, set] = useState({
    code: existing?.equipment_code ?? "",
    quantity: String(existing?.quantity ?? 1),
    reason: "",
  });
  return (
    <CommandForm
      presentation="dialog"
      title={t(remove ? "equipment.remove" : existing ? "equipment.editItem" : "equipment.add")}
      values={v}
      onClose={onClose}
      submitTone={remove ? "danger" : undefined}
      disabled={
        !v.code ||
        (!existing && !types.some((type) => type.code === v.code && type.is_active)) ||
        !v.reason.trim() ||
        (!remove && !roomLimits.quantity.safeParse(Number(v.quantity)).success)
      }
      onSubmit={() =>
        remove && existing
          ? actions.remove({
              room_id: roomId,
              equipment_code: v.code,
              expected_revision: existing.revision,
              reason: v.reason,
            })
          : actions.set({
              room_id: roomId,
              equipment_code: v.code,
              quantity: Number(v.quantity),
              reason: v.reason,
              expected_revision: existing?.revision ?? null,
            })
      }
    >
      {!existing && (
        <Select
          searchable
          label={t("equipment.type")}
          value={v.code}
          required
          onValueChange={(code) => set({ ...v, code })}
        >
          <option value="">{t("equipment.choose")}</option>
          {types
            .filter((type) => type.is_active)
            .map((type) => (
              <option key={type.code} value={type.code}>
                {type.name}
              </option>
            ))}
        </Select>
      )}
      {!remove && (
        <Input
          label={t("equipment.quantity")}
          type="number"
          value={v.quantity}
          min={roomLimits.quantity.minValue ?? undefined}
          max={roomLimits.quantity.maxValue ?? undefined}
          step={1}
          required
          onChange={(event) => set({ ...v, quantity: event.target.value })}
        />
      )}
      <Textarea
        label={t("equipment.reason")}
        value={v.reason}
        required
        maxLength={remove ? roomLimits.removeReason : roomLimits.setReason}
        onChange={(event) => set({ ...v, reason: event.target.value })}
      />
    </CommandForm>
  );
}
