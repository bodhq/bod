import type { EventRead } from "@bod/api-client";

import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DateTimePicker,
  Input,
  localInstant,
  RecordPicker,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useEventActions } from "../api";

export function EventForm({ event, onClose }: { event?: EventRead; onClose: () => void }) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const [values, set] = useState({
    title: event?.title ?? "",
    description: event?.description ?? "",
    starts_at: event ? localInstant(event.starts_at) : "",
    ends_at: event ? localInstant(event.ends_at) : "",
    all_day: event?.all_day ?? false,
    location: event?.location ?? "",
    target_group_ids: event?.target_group_ids ?? [],
    status: event?.status ?? "active",
  });
  const common = () => ({
    title: values.title,
    description: values.description || null,
    starts_at: schoolInstant(values.starts_at),
    ends_at: schoolInstant(values.ends_at),
    all_day: values.all_day,
    timezone: event?.timezone ?? "Europe/Prague",
    location: values.location || null,
  });
  return (
    <CommandForm
      title={event ? t("edit") : t("newEvent")}
      values={values}
      onClose={onClose}
      disabled={
        !values.title.trim() ||
        !values.starts_at ||
        values.ends_at <= values.starts_at ||
        !values.target_group_ids.length
      }
      onSubmit={() =>
        event
          ? actions.change(event.id, {
              ...common(),
              status: values.status,
              expected_revision: event.revision,
            })
          : actions.create({ ...common(), target_group_ids: values.target_group_ids })
      }
    >
      <Input
        label={t("name")}
        value={values.title}
        onChange={(e) => set({ ...values, title: e.target.value })}
        required
        maxLength={200}
      />
      <Textarea
        label={t("descriptionLabel")}
        value={values.description}
        onChange={(e) => set({ ...values, description: e.target.value })}
        maxLength={20000}
      />
      {values.all_day ? (
        <div className="ui-form-grid">
          <DatePicker
            label={t("starts")}
            value={values.starts_at.split("T")[0] ?? ""}
            onChange={(day) => set({ ...values, starts_at: `${day}T00:00` })}
            required
          />
          <DatePicker
            label={t("ends")}
            value={values.ends_at.split("T")[0] ?? ""}
            onChange={(day) => set({ ...values, ends_at: `${day}T00:00` })}
            required
          />
        </div>
      ) : (
        <div className="ui-form-grid">
          <DateTimePicker
            label={t("starts")}
            value={values.starts_at}
            onChange={(starts_at) => set({ ...values, starts_at })}
            required
          />
          <DateTimePicker
            label={t("ends")}
            value={values.ends_at}
            onChange={(ends_at) => set({ ...values, ends_at })}
            required
          />
        </div>
      )}
      <Checkbox
        label={t("allDay")}
        checked={values.all_day}
        onChange={(e) =>
          set({
            ...values,
            all_day: e.target.checked,
            ...(e.target.checked
              ? {
                  starts_at: values.starts_at ? `${values.starts_at.split("T")[0]}T00:00` : "",
                  ends_at: values.ends_at ? `${values.ends_at.split("T")[0]}T00:00` : "",
                }
              : {}),
          })
        }
      />
      {values.all_day && <p>{t("allDayHint")}</p>}
      <Input
        label={t("location")}
        value={values.location}
        onChange={(e) => set({ ...values, location: e.target.value })}
        maxLength={500}
      />
      {!event && (
        <RecordPicker
          multiple
          resource="teaching_groups"
          label={t("group")}
          value={values.target_group_ids}
          onChange={(target_group_ids) => set({ ...values, target_group_ids })}
        />
      )}
      {event && (
        <ChoiceGroup
          label={t("value")}
          value={values.status}
          onChange={(status) => set({ ...values, status })}
          options={[
            { value: "active", label: t("active") },
            { value: "cancelled", label: t("cancelled") },
          ]}
        />
      )}
    </CommandForm>
  );
}
