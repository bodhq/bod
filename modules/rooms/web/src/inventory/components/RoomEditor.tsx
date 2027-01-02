import type { RoomImpactRequest } from "@bod/api-client";
import type { ApiError, Row } from "@bod/core";
import type { ImpactConfirmation } from "../../availability/hooks/useRoomImpactReview";

import {
  Badge,
  Checkbox,
  Dialog,
  ErrorState,
  FormActions,
  FormGrid,
  Input,
  i18n as moduleI18n,
  rowLabel,
  Select,
  SupportingText,
  useConfirm,
  useTranslation as useModuleTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useId, useState } from "react";

import { RoomImpactReview } from "../../availability/components/RoomImpactReview";
import { roomLimits } from "../../workspace/limits";

export function RoomEditor({
  initial,
  types,
  onSave,
  onClose,
}: {
  initial?: Row;
  types: Row[];
  onSave: (values: Row) => Promise<void>;
  onClose: () => void;
}) {
  useModuleTranslation("rooms");
  const formId = useId();
  const [code, setCode] = useState(String(initial?.code ?? "")),
    [name, setName] = useState(String(initial?.name ?? "")),
    [capacity, setCapacity] = useState(String(initial?.capacity ?? 30)),
    [type, setType] = useState(String(initial?.room_type_code ?? "")),
    [active, setActive] = useState(initial?.is_active !== false);
  const confirm = useConfirm();
  const [review, setReview] = useState(false);
  const selectedType = types.find((row) => row.code === type);
  const changed =
    code !== String(initial?.code ?? "") ||
    name !== String(initial?.name ?? "") ||
    capacity !== String(initial?.capacity ?? 30) ||
    type !== String(initial?.room_type_code ?? "") ||
    active !== (initial?.is_active !== false);
  const changes = {
    code: code.trim(),
    name: name.trim() || null,
    capacity: Number(capacity),
    room_type_code: type,
    is_active: active,
  } satisfies RoomImpactRequest["changes"];
  const save = useMutation<void, ApiError, ImpactConfirmation | null>({
    mutationFn: (confirmation) =>
      onSave(confirmation ? { ...changes, impact_confirmation: confirmation } : changes),
  });
  useUnsavedChanges(changed && !save.isSuccess);
  const close = () => {
    if (save.isPending) return;
    if (changed && !save.isSuccess)
      confirm({
        title: moduleI18n.t("rooms:copy.discardTheRoomDraft"),
        description: moduleI18n.t("rooms:copy.changesHaveNotBeenSaved"),
        confirmLabel: moduleI18n.t("rooms:copy.discardChanges"),
        destructive: true,
        onConfirm: onClose,
      });
    else onClose();
  };
  if (review && initial?.id)
    return (
      <Dialog
        dismissOnBackdrop
        open
        contentKey="impact"
        title={moduleI18n.t("rooms:finder.impactTitle")}
        onClose={close}
        busy={save.isPending}
      >
        <RoomImpactReview
          roomId={String(initial.id)}
          changes={changes}
          clearError={save.reset}
          pending={save.isPending}
          error={save.error}
          onBack={() => {
            save.reset();
            setReview(false);
          }}
          onClose={close}
          onConfirm={(confirmation) => save.mutate(confirmation)}
        />
      </Dialog>
    );
  return (
    <Dialog
      dismissOnBackdrop
      open
      contentKey="edit"
      title={initial ? moduleI18n.t("rooms:copy.editRoom") : moduleI18n.t("rooms:copy.newRoom")}
      onClose={close}
      busy={save.isPending}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (initial && changed) setReview(true);
          else save.mutate(null);
        }}
      >
        {initial && (
          <section
            className="room-editor-preview"
            aria-label={moduleI18n.t("rooms:copy.roomPreview")}
          >
            <div>
              <p className="font-semibold">{name.trim() || code.trim() || rowLabel(initial)}</p>
              <p className="text-sm text-(--color-text-secondary)">
                {selectedType ? rowLabel(selectedType) : moduleI18n.t("rooms:copy.chooseARoomType")}
              </p>
            </div>
            <span className="flex items-center gap-2">
              <Users size={20} aria-hidden="true" />
              {Number.isInteger(Number(capacity)) && Number(capacity) > 0
                ? moduleI18n.t("rooms:copy.seats", { value0: capacity })
                : moduleI18n.t("rooms:copy.capacityNotProvided")}
            </span>
            <Badge kind="status" tone={active ? "success" : "neutral"}>
              {active
                ? moduleI18n.t("rooms:copy.inService")
                : moduleI18n.t("rooms:copy.outOfService")}
            </Badge>
          </section>
        )}
        <FormGrid>
          <Input
            label={moduleI18n.t("rooms:copy.code")}
            placeholder={moduleI18n.t("rooms:copy.forExample201")}
            required
            maxLength={roomLimits.roomCode}
            value={code}
            disabled={save.isPending}
            onChange={(event) => setCode(event.target.value)}
          />
          <Input
            label={moduleI18n.t("rooms:copy.name")}
            placeholder={moduleI18n.t("rooms:copy.forExampleChemistryLaboratory")}
            maxLength={roomLimits.roomName}
            value={name}
            disabled={save.isPending}
            onChange={(event) => setName(event.target.value)}
          />
        </FormGrid>
        <Select
          label={moduleI18n.t("rooms:copy.roomType")}
          required
          value={type}
          disabled={save.isPending}
          onValueChange={(value) => setType(value)}
        >
          <option value="">{moduleI18n.t("rooms:copy.chooseHowTheSpaceIsUsed")}</option>
          {type && !types.some((row) => row.code === type) && <option value={type}>{type}</option>}
          {types.map((row) => (
            <option key={String(row.code)} value={String(row.code)}>
              {rowLabel(row)}
            </option>
          ))}
        </Select>
        {!types.length && (
          <SupportingText tone="warning">
            {moduleI18n.t("rooms:copy.createARoomTypeInTheRoom")}
          </SupportingText>
        )}
        <Input
          label={moduleI18n.t("rooms:copy.capacity")}
          type="number"
          min={1}
          step={1}
          required
          value={capacity}
          disabled={save.isPending}
          onChange={(event) => setCapacity(event.target.value)}
        />
        <Checkbox
          label={moduleI18n.t("rooms:copy.theRoomIsInUse")}
          checked={active}
          disabled={save.isPending}
          onChange={(event) => setActive(event.target.checked)}
        />
        {save.isError && <ErrorState error={save.error} />}
        <FormActions
          form={formId}
          dirty={changed && !save.isSuccess}
          onCancel={close}
          pending={save.isPending}
          disabled={
            !code.trim() || !type || !Number.isInteger(Number(capacity)) || Number(capacity) < 1
          }
          submitLabel={moduleI18n.t("rooms:copy.saveRoom")}
        />
      </form>
    </Dialog>
  );
}
