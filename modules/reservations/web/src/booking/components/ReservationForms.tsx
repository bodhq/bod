import type { ResourceRead } from "@bod/api-client";

import { zResourceCreate, zUpdateResource } from "@bod/api-client/zod.gen";
import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  Input,
  RecordPicker,
  requireValue,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useReservationActions } from "../../schedule/api";

export function ResourceForm({
  resource,
  onClose,
}: {
  resource?: ResourceRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("reservations");
  const actions = useReservationActions();
  const fields = resource ? zUpdateResource.shape : zResourceCreate.shape;
  const capacityRule = resource
    ? zUpdateResource.shape.capacity
    : zResourceCreate.shape.capacity.unwrap().unwrap();
  const [values, set] = useState({
    name: resource?.name ?? "",
    kind: resource?.kind ?? ("equipment" as "equipment" | "room"),
    room_id: resource?.room_id ?? "",
    capacity: resource?.capacity ?? zResourceCreate.shape.capacity.parse(undefined),
    is_active: resource?.is_active ?? true,
  });
  const room = values.kind === "room";
  const canLinkRoom = usePermissions()("rooms.manage");
  const capacity = room ? 1 : values.capacity;
  return (
    <CommandForm
      recoverable
      title={t(resource ? "booking.editResource" : "newResource")}
      values={values}
      onClose={onClose}
      disabled={
        !fields.name.safeParse(values.name.trim()).success ||
        !capacityRule.safeParse(capacity).success ||
        (room && !values.room_id) ||
        (!!resource && !resource.revision)
      }
      onSubmit={() =>
        resource
          ? actions.updateResource(resource.id, {
              name: values.name.trim(),
              capacity,
              is_active: values.is_active,
              expected_revision: requireValue(resource.revision),
            })
          : actions.createResource({
              name: values.name.trim(),
              kind: values.kind,
              capacity,
              room_id: room ? values.room_id : null,
            })
      }
    >
      <Input
        label={t("name")}
        value={values.name}
        onChange={(e) => set({ ...values, name: e.target.value })}
        required
        maxLength={fields.name.maxLength ?? undefined}
      />
      {(canLinkRoom || resource) && (
        <ChoiceGroup
          disabled={!!resource}
          label={t("kind")}
          value={values.kind}
          onChange={(kind) => set({ ...values, kind })}
          options={[
            { value: "equipment", label: t("equipment") },
            { value: "room", label: t("room") },
          ]}
        />
      )}
      {room && !resource && canLinkRoom && (
        <RecordPicker
          resource="rooms"
          label={t("room")}
          value={values.room_id ? [values.room_id] : []}
          onChange={(ids) => set({ ...values, room_id: ids[0] ?? "" })}
        />
      )}
      {room ? (
        <p>{t("booking.wholeRoom")}</p>
      ) : (
        <Input
          label={t("capacity")}
          type="number"
          min={capacityRule.minValue ?? undefined}
          max={capacityRule.maxValue ?? undefined}
          required
          value={values.capacity}
          onChange={(e) => set({ ...values, capacity: Number(e.target.value) })}
        />
      )}
      {resource && (
        <Checkbox
          label={t("booking.resourceActive")}
          checked={values.is_active}
          onChange={(event) => set({ ...values, is_active: event.target.checked })}
        />
      )}
    </CommandForm>
  );
}
