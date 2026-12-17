import type { EventRead } from "@bod/api-client";

import {
  addDays,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DateRangePicker,
  DateTimePicker,
  DetailList,
  ErrorState,
  Input,
  isSchoolDate,
  LoadingState,
  localInstant,
  RecordPicker,
  requireValue,
  schoolTimeZone,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { audienceQuery, eventInterval } from "../api";
import { useEventActions } from "../hooks/useEvents";

export function EventForm({
  event,
  initialDay = "",
  onClose,
  onSaved,
}: {
  event?: EventRead;
  initialDay?: string;
  onClose: () => void;
  onSaved: (day: string) => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const previousTimes = useRef<{ start: string; end: string } | null>(null);
  const [values, set] = useState({
    title: event?.title ?? "",
    description: event?.description ?? "",
    starts_at: event ? localInstant(event.starts_at) : initialDay ? `${initialDay}T00:00` : "",
    ends_at: event
      ? localInstant(event.ends_at)
      : initialDay
        ? `${addDays(initialDay, 1)}T00:00`
        : "",
    all_day: event?.all_day ?? !!initialDay,
    location: event?.location ?? "",
    target_group_ids: event?.target_group_ids ?? [],
    status: event?.status ?? "active",
    publish: true,
  });
  const startDay = isSchoolDate(values.starts_at.slice(0, 10)) ? values.starts_at.slice(0, 10) : "";
  const lastDay = isSchoolDate(values.ends_at.slice(0, 10))
    ? addDays(
        values.ends_at.slice(0, 10),
        values.all_day || values.ends_at.endsWith("T00:00") ? -1 : 0,
      )
    : startDay;
  const interval = eventInterval(values.starts_at, values.ends_at);
  const audience = useQuery(
    audienceQuery(
      event?.id ?? "",
      event && interval && values.target_group_ids.length
        ? {
            target_group_ids: values.target_group_ids,
            starts_at: interval.starts_at,
            timezone: event.timezone,
          }
        : null,
    ),
  );
  const stale = !!event && audience.isSuccess && audience.data.event_revision !== event.revision;
  const common = () => ({
    title: values.title,
    description: values.description || null,
    ...requireValue(interval),
    all_day: values.all_day,
    timezone: event?.timezone ?? schoolTimeZone(),
    location: values.location || null,
  });
  return (
    <CommandForm
      recoverable
      title={event ? t("edit") : t("newEvent")}
      submitLabel={t(event ? "saveEvent" : values.publish ? "publishNow" : "saveDraft")}
      values={values}
      onClose={onClose}
      onSaved={() => onSaved(startDay)}
      disabled={
        !values.title.trim() ||
        !interval ||
        !values.target_group_ids.length ||
        values.target_group_ids.length > 100 ||
        (!!event && (!audience.isSuccess || audience.isFetching || stale))
      }
      onSubmit={() =>
        event
          ? actions.change(event.id, {
              ...common(),
              status: values.status,
              expected_revision: event.revision,
              target_group_ids: values.target_group_ids,
              audience_revision: requireValue(audience.data).audience_revision,
            })
          : actions.create({
              ...common(),
              target_group_ids: values.target_group_ids,
              publish: values.publish,
            })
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
      <Checkbox
        label={t("allDay")}
        checked={values.all_day}
        onChange={(e) => {
          if (e.target.checked) {
            previousTimes.current = {
              start: values.starts_at.slice(11),
              end: values.ends_at.slice(11),
            };
            const finalDay = lastDay < startDay ? startDay : lastDay;
            set({
              ...values,
              all_day: true,
              starts_at: startDay ? `${startDay}T00:00` : "",
              ends_at: finalDay ? `${addDays(finalDay, 1)}T00:00` : "",
            });
          } else {
            const times = previousTimes.current;
            const endDay = times?.end === "00:00" ? values.ends_at.slice(0, 10) : lastDay;
            set({
              ...values,
              all_day: false,
              starts_at: startDay ? `${startDay}T${times?.start || "00:00"}` : "",
              ends_at: endDay && times?.end ? `${endDay}T${times.end}` : "",
            });
          }
        }}
      />
      {values.all_day ? (
        <DateRangePicker
          label={t("eventDays")}
          value={{ from: startDay, to: lastDay }}
          presets
          onChange={({ from, to }) =>
            set({ ...values, starts_at: `${from}T00:00`, ends_at: `${addDays(to, 1)}T00:00` })
          }
        />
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
      {values.starts_at && values.ends_at && !interval && (
        <p role="alert">{t("invalidInterval")}</p>
      )}
      <Input
        label={t("location")}
        value={values.location}
        onChange={(e) => set({ ...values, location: e.target.value })}
        maxLength={500}
      />
      <RecordPicker
        multiple
        limit={100}
        resource="teaching_groups"
        label={t("group")}
        value={values.target_group_ids}
        onChange={(target_group_ids) => set({ ...values, target_group_ids })}
      />
      {!event && (
        <Checkbox
          label={t("events.publishOnSave")}
          checked={values.publish}
          onChange={(e) => set({ ...values, publish: e.target.checked })}
        />
      )}
      {event && (
        <>
          {!interval || !values.target_group_ids.length ? null : audience.isPending ? (
            <LoadingState layout="inline" />
          ) : audience.error ? (
            <ErrorState error={audience.error} onRetry={() => audience.refetch()} />
          ) : (
            audience.data && (
              <DetailList
                layout="columns"
                items={[
                  {
                    key: "recipients",
                    label: t("events.recipients"),
                    value: audience.data.recipient_ids.length,
                  },
                  {
                    key: "added",
                    label: t("events.addedRecipients"),
                    value: audience.data.added_recipient_ids.length,
                  },
                  {
                    key: "removed",
                    label: t("events.removedRecipients"),
                    value: audience.data.removed_recipient_ids.length,
                  },
                ]}
              />
            )
          )}
          {stale && <p role="alert">{t("events.stale")}</p>}
        </>
      )}
      {event && event.status !== "draft" && (
        <ChoiceGroup
          label={t("events.status")}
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
