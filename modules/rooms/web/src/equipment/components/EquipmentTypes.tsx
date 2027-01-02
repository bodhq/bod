import type { EquipmentTypeRead } from "@bod/api-client";

import {
  Badge,
  Button,
  Checkbox,
  CommandForm,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  RecordRow,
  Stack,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { roomLimits } from "../../workspace/limits";
import { useEquipmentActions, useEquipmentTypes } from "../api";

export function EquipmentTypes({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("rooms");
  const query = useEquipmentTypes();
  const [editing, setEditing] = useState<EquipmentTypeRead | null | undefined>();
  return (
    <Dialog open title={t("equipment.types")} onClose={onClose} showCancel>
      <Stack>
        {editing !== undefined && (
          <EquipmentTypeForm type={editing} onClose={() => setEditing(undefined)} />
        )}
        <div className="page-actions">
          <Button onClick={() => setEditing(null)}>{t("equipment.newType")}</Button>
        </div>
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : !query.data.length ? (
          <EmptyState title={t("equipment.noTypes")} />
        ) : (
          <ul className="ui-plain-list">
            {query.data.map((row) => (
              <RecordRow
                key={row.code}
                title={row.name}
                actions={
                  <Button variant="secondary" onClick={() => setEditing(row)}>
                    {t("equipment.edit")}
                  </Button>
                }
              >
                <p>{row.code}</p>
                {!row.is_active && <Badge kind="status">{t("equipment.inactive")}</Badge>}
              </RecordRow>
            ))}
          </ul>
        )}
      </Stack>
    </Dialog>
  );
}

function EquipmentTypeForm({
  type,
  onClose,
}: {
  type: EquipmentTypeRead | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const actions = useEquipmentActions();
  const [v, set] = useState({
    code: type?.code ?? "",
    name: type?.name ?? "",
    active: type?.is_active ?? true,
    reason: "",
  });
  return (
    <CommandForm
      title={t(type ? "equipment.editType" : "equipment.newType")}
      presentation="dialog"
      values={v}
      onClose={onClose}
      disabled={
        !v.name.trim() ||
        (!type && !roomLimits.equipmentCode.safeParse(v.code).success) ||
        (!!type && (!v.reason.trim() || !type.revision))
      }
      onSubmit={() =>
        type
          ? actions.updateType(type.code, {
              name: v.name,
              is_active: v.active,
              reason: v.reason,
              expected_revision: type.revision ?? "",
            })
          : actions.createType({ code: v.code, name: v.name })
      }
    >
      {!type && (
        <Input
          label={t("equipment.code")}
          value={v.code}
          required
          maxLength={roomLimits.equipmentCode.maxLength ?? undefined}
          pattern={roomLimits.equipmentCode.toJSONSchema().pattern}
          description={t("equipment.codeHint")}
          onChange={(event) => set({ ...v, code: event.target.value })}
        />
      )}
      <Input
        label={t("equipment.name")}
        value={v.name}
        required
        maxLength={type ? roomLimits.equipmentUpdateName : roomLimits.equipmentName}
        onChange={(event) => set({ ...v, name: event.target.value })}
      />
      {type && (
        <>
          <Checkbox
            label={t("equipment.active")}
            checked={v.active}
            onChange={(event) => set({ ...v, active: event.target.checked })}
          />
          <Textarea
            label={t("equipment.reason")}
            value={v.reason}
            required
            maxLength={roomLimits.equipmentReason}
            onChange={(event) => set({ ...v, reason: event.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
