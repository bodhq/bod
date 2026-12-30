import type { EventRead } from "@bod/api-client";

import {
  addDays,
  Checkbox,
  ChoiceGroup,
  ChoicePicker,
  CommandForm,
  DateRangePicker,
  DateTimeRangePicker,
  DetailList,
  ErrorState,
  Input,
  isSchoolDate,
  isUncertainCommandError,
  LoadingState,
  RecordPicker,
  requireValue,
  schoolTimeZone,
  Textarea,
  today,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useTeachingChoices } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { audienceQuery, eventInterval } from "../api";
import { eventDraft, eventLimits } from "../event-draft";
import { useEventActions } from "../hooks/useEvents";
import { EventConflict } from "./EventConflict";

export function EventForm({
  event: original,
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
  const Preview = useExtension("calendar.move-preview");
  const actions = useEventActions();
  const previousTimes = useRef<{ start: string; end: string } | null>(null);
  const [event, setEvent] = useState(original);
  const [values, set] = useState(() => eventDraft(original, initialDay));
  const [conflict, setConflict] = useState(false);
  const [review, setReview] = useState(0);
  const startDay = isSchoolDate(values.starts_at.slice(0, 10)) ? values.starts_at.slice(0, 10) : "";
  const lastDay = isSchoolDate(values.ends_at.slice(0, 10))
    ? addDays(
        values.ends_at.slice(0, 10),
        values.all_day || values.ends_at.endsWith("T00:00") ? -1 : 0,
      )
    : startDay;
  const directory = usePermissions()("school.manage");
  const groups = useTeachingChoices(startDay || today(), !directory);
  const names = Object.fromEntries(
    (groups.data ?? []).map((row) => [row.group_id, row.group_name]),
  );
  const interval = eventInterval(values.starts_at, values.ends_at);
  const audience = useQuery(
    audienceQuery(
      event?.id ?? "",
      event && !conflict && interval && values.target_group_ids.length
        ? {
            target_group_ids: values.target_group_ids,
            starts_at: interval.starts_at,
            timezone: event.timezone,
          }
        : null,
      review,
    ),
  );
  const stale =
    !!event &&
    (conflict ||
      (audience.isSuccess &&
        audience.fetchStatus === "idle" &&
        audience.data.event_revision !== event.revision));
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
      size="wide"
      key={review}
      hasPendingChanges={review > 0}
      recoverable
      title={event ? t("edit") : t("newEvent")}
      feedback={event ? "saved" : values.publish ? "published" : "draft"}
      submitLabel={t(event ? "saveEvent" : values.publish ? "publishNow" : "saveDraft")}
      values={values}
      onClose={onClose}
      onSaved={() => onSaved(startDay)}
      disabled={
        !values.title.trim() ||
        !interval ||
        !values.target_group_ids.length ||
        (eventLimits.groups !== undefined && values.target_group_ids.length > eventLimits.groups) ||
        (!!event && (!audience.isSuccess || audience.fetchStatus !== "idle" || stale))
      }
      onSubmit={async () => {
        if (event) {
          try {
            return await actions.change(event.id, {
              ...common(),
              status: values.status,
              expected_revision: event.revision,
              target_group_ids: values.target_group_ids,
              audience_revision: requireValue(audience.data).audience_revision,
            });
          } catch (error) {
            if (
              error instanceof Error &&
              "reason" in error &&
              !isUncertainCommandError(error) &&
              (error.reason === "stale_revision" || error.reason === "calendar_audience_stale")
            )
              setConflict(true);
            throw error;
          }
        }
        return actions.create({
          ...common(),
          target_group_ids: values.target_group_ids,
          publish: values.publish,
        });
      }}
    >
      <Input
        label={t("name")}
        value={values.title}
        onChange={(e) => set({ ...values, title: e.target.value })}
        required
        maxLength={eventLimits.title}
      />
      <Textarea
        label={t("descriptionLabel")}
        value={values.description}
        onChange={(e) => set({ ...values, description: e.target.value })}
        maxLength={eventLimits.description}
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
        <DateTimeRangePicker
          required
          value={{ from: values.starts_at, to: values.ends_at }}
          onChange={({ from: starts_at, to: ends_at }) => set({ ...values, starts_at, ends_at })}
        />
      )}
      {Preview &&
        event &&
        interval &&
        (Date.parse(event.starts_at) !== Date.parse(interval.starts_at) ||
          Date.parse(event.ends_at) !== Date.parse(interval.ends_at)) && (
          <Preview eventId={event.id} {...interval} />
        )}
      {values.starts_at && values.ends_at && !interval && (
        <p role="alert">{t("invalidInterval")}</p>
      )}
      <Input
        label={t("location")}
        value={values.location}
        onChange={(e) => set({ ...values, location: e.target.value })}
        maxLength={eventLimits.location}
      />
      {directory ? (
        <RecordPicker
          multiple
          limit={eventLimits.groups}
          resource="teaching_groups"
          label={t("group")}
          value={values.target_group_ids}
          onChange={(target_group_ids) => set({ ...values, target_group_ids })}
        />
      ) : groups.isError ? (
        <ErrorState error={groups.error} onRetry={groups.refetch} />
      ) : groups.isPending ? (
        <LoadingState layout="inline" />
      ) : !Object.keys(names).length && !values.target_group_ids.length ? (
        <p role="status">{t("noTeachingGroups")}</p>
      ) : (
        <ChoicePicker
          multiple
          label={t("group")}
          limit={eventLimits.groups}
          options={Object.entries(names).map(([value, label]) => ({ value, label }))}
          selectedLabels={Object.fromEntries(
            values.target_group_ids.map((id) => [id, names[id] ?? t("events.unknownGroup")]),
          )}
          value={values.target_group_ids}
          onChange={(target_group_ids) => set({ ...values, target_group_ids })}
        />
      )}
      {!event && (
        <Checkbox
          label={t("events.publishOnSave")}
          checked={values.publish}
          onChange={(e) => set({ ...values, publish: e.target.checked })}
        />
      )}
      {event && (
        <>
          {stale ? (
            <EventConflict
              original={event}
              draft={values}
              onApply={(latest, merged) => {
                previousTimes.current = null;
                setEvent(latest);
                set(merged);
                setConflict(false);
                setReview((count) => count + 1);
              }}
            />
          ) : !interval || !values.target_group_ids.length ? null : audience.isPending ||
            audience.fetchStatus !== "idle" ? (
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
          {!stale && review > 0 && audience.isSuccess && (
            <p role="status">{t("events.reviewAgain")}</p>
          )}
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
