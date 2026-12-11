import type { ResourceRead } from "@bod/api-client";

import {
  ChoiceGroup,
  CommandForm,
  collectPages,
  DateTimePicker,
  ErrorState,
  Input,
  RecordPicker,
  request,
  Select,
  schoolInstant,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useReservationActions } from "../api";
export function ReservationForm({
  onClose,
  initialResource = "",
}: {
  onClose: () => void;
  initialResource?: string;
}) {
  const { t } = useTranslation("reservations");
  const actions = useReservationActions();
  const resources = useQuery({
    queryKey: ["reservations", "all-resources"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<ResourceRead[]>("GET", "/api/v1/reservations/resources", {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });
  const [values, set] = useState({
    resource_id: initialResource,
    starts_at: "",
    ends_at: "",
    quantity: 1,
    purpose: "",
  });
  return (
    <CommandForm
      title={t("newReservation")}
      submitLabel={t("newReservation")}
      values={values}
      onClose={onClose}
      disabled={
        !values.resource_id ||
        !values.starts_at ||
        !values.ends_at ||
        values.ends_at <= values.starts_at ||
        !values.purpose.trim()
      }
      onSubmit={() =>
        actions.reserve({
          ...values,
          starts_at: schoolInstant(values.starts_at),
          ends_at: schoolInstant(values.ends_at),
        })
      }
    >
      {resources.isError && (
        <ErrorState error={resources.error} onRetry={() => resources.refetch()} />
      )}
      <Select
        label={t("resource")}
        value={values.resource_id}
        onValueChange={(resource_id) => set({ ...values, resource_id })}
        required
        searchable
      >
        <option value="">{t("resource")}</option>
        {resources.data
          ?.filter((r) => r.is_active)
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
      </Select>
      <div className="ui-form-grid">
        <DateTimePicker
          label={t("starts")}
          required
          value={values.starts_at}
          onChange={(starts_at) => set({ ...values, starts_at })}
        />
        <DateTimePicker
          label={t("ends")}
          required
          value={values.ends_at}
          onChange={(ends_at) => set({ ...values, ends_at })}
        />
      </div>
      <Input
        label={t("quantity")}
        type="number"
        min={1}
        max={resources.data?.find((r) => r.id === values.resource_id)?.capacity ?? 10000}
        required
        value={values.quantity}
        onChange={(e) => set({ ...values, quantity: Number(e.target.value) })}
      />
      <Input
        label={t("purpose")}
        required
        maxLength={1000}
        value={values.purpose}
        onChange={(e) => set({ ...values, purpose: e.target.value })}
      />
    </CommandForm>
  );
}
export function ResourceForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("reservations");
  const actions = useReservationActions();
  const [values, set] = useState({
    name: "",
    kind: "equipment" as "equipment" | "room",
    room_id: "",
    capacity: 1,
  });
  return (
    <CommandForm
      title={t("newResource")}
      values={values}
      onClose={onClose}
      disabled={!values.name.trim() || (values.kind === "room" && !values.room_id)}
      onSubmit={() =>
        actions.createResource({
          ...values,
          room_id: values.kind === "room" ? values.room_id : null,
        })
      }
    >
      <Input
        label={t("name")}
        value={values.name}
        onChange={(e) => set({ ...values, name: e.target.value })}
        required
        maxLength={200}
      />
      <ChoiceGroup
        label={t("kind")}
        value={values.kind}
        onChange={(kind) => set({ ...values, kind })}
        options={[
          { value: "equipment", label: t("equipment") },
          { value: "room", label: t("room") },
        ]}
      />
      {values.kind === "room" && (
        <RecordPicker
          resource="rooms"
          label={t("room")}
          value={[values.room_id]}
          onChange={(ids) => set({ ...values, room_id: ids[0] ?? "" })}
        />
      )}
      <Input
        label={t("capacity")}
        type="number"
        min={1}
        max={10000}
        required
        value={values.capacity}
        onChange={(e) => set({ ...values, capacity: Number(e.target.value) })}
      />
    </CommandForm>
  );
}
