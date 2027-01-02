import type { EventRead, OccurrenceRead } from "@bod/api-client";

import { zOccurrenceChange } from "@bod/api-client/zod.gen";
import {
  AsyncList,
  Badge,
  Button,
  ChoiceGroup,
  CommandForm,
  DateTimeRangePicker,
  DetailList,
  Dialog,
  EmptyState,
  FormNavigation,
  IntervalText,
  LoadMore,
  localInstant,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordAttachments,
  RecordRow,
  requireValue,
  Stack,
  Textarea,
  TextContent,
  useAuthStore,
  useAuthUser,
  useExtension,
  useFormNavigation,
  usePermissions,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useState } from "react";

import { eventInterval, useEventOccurrences } from "../api";
import { useEventEditor } from "../hooks/useEventEditor";
import { useEventActions } from "../hooks/useEvents";
import { EventPublish } from "./EventPublish";
import { EventRegistration } from "./EventRegistration";
import { EventSeries } from "./EventSeries";
import { EventTime } from "./EventTime";

export function EventDetails(props: Parameters<typeof EventWorkspace>[0]) {
  const session = useAuthStore((state) => state.sessionVersion);
  return (
    <FormNavigation key={`${session}:${props.event.id}:${props.event.status}`}>
      <EventWorkspace {...props} />
    </FormNavigation>
  );
}

function EventWorkspace({
  event,
  onClose,
  onEdit,
}: {
  event: EventRead;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation("calendar");
  const can = usePermissions();
  const user = useAuthUser();
  const editable =
    can("calendar.manage") || (can("calendar.write") && event.organizer_id === user?.id);
  const editor = useEventEditor();
  const canWrite = editable && can("calendar.write");
  const canEditDates = editable && event.status !== "cancelled";
  const occurrences = useEventOccurrences(event.id);
  const [publish, setPublish] = useState(false);
  const [editing, setEditing] = useState<OccurrenceRead | "new" | null>(null);
  const [impactDate, setImpactDate] = useState<OccurrenceRead | null>(null);
  const [impactDirty, setImpactDirty] = useState(false);
  const TeachingImpact = useExtension("calendar.teaching-impact");
  const canCheckTeaching = editable && (can("timetable.edit") || can("timetable.substitute"));
  const [requested, change] = useState("event");
  const section =
    (requested === "registration" && !editable) ||
    (requested === "teaching" && (!canCheckTeaching || !TeachingImpact))
      ? "event"
      : requested;
  const navigate = useFormNavigation(impactDirty);
  return (
    <Dialog showCancel open size="wide" title={event.title} onClose={() => navigate(onClose)}>
      <Stack>
        <Panel stack>
          <PanelHeader title={<EventTime event={event} />} />
          {editable && !canWrite && <p className="panel-description">{t("events.manageOnly")}</p>}
          <PanelToolbar
            align="end"
            actions={
              <>
                {editor && canWrite && !event.occurrence_id && (
                  <Button variant="secondary" onClick={() => navigate(onEdit)}>
                    {t("edit")}
                  </Button>
                )}
                {canWrite && event.status === "draft" && (
                  <Button onClick={() => navigate(() => setPublish(true))}>
                    {t("events.publish")}
                  </Button>
                )}
              </>
            }
          >
            <ViewSwitcher
              label={event.title}
              items={[
                { id: "event", title: t("about") },
                { id: "dates", title: t("events.occurrences") },
                ...(editable ? [{ id: "registration", title: t("events.registration") }] : []),
                ...(canCheckTeaching && TeachingImpact
                  ? [{ id: "teaching", title: t("teaching") }]
                  : []),
              ]}
              value={section}
              onChange={(value) => {
                if (value !== section)
                  navigate(() => {
                    change(value);
                    setImpactDirty(false);
                  });
              }}
            />
          </PanelToolbar>
          {section === "event" && (
            <>
              <DetailList
                items={[
                  ...(event.location
                    ? [
                        {
                          key: "location",
                          kind: "location" as const,
                          label: t("location"),
                          value: event.location,
                        },
                      ]
                    : []),
                  {
                    key: "status",
                    kind: "label" as const,
                    label: t("events.status"),
                    value: <Badge kind="status">{t(event.status)}</Badge>,
                  },
                  ...(event.organizer_name
                    ? [
                        {
                          key: "organizer",
                          kind: "person" as const,
                          label: t("events.organizer"),
                          value: event.organizer_name,
                        },
                      ]
                    : []),
                  ...((event.target_groups ?? []).length
                    ? [
                        {
                          key: "groups",
                          kind: "group" as const,
                          label: t("group"),
                          value: (event.target_groups ?? []).map((group) => group.name).join(", "),
                        },
                      ]
                    : []),
                ]}
              />
              {event.description && <TextContent>{event.description}</TextContent>}
              <RecordAttachments
                sourceType="school_events"
                sourceId={event.id}
                sourceLabel={event.title}
                editable={canWrite}
              />
            </>
          )}
        </Panel>
        {section === "teaching" && canCheckTeaching && TeachingImpact && (
          <TeachingImpact event={event} onDirtyChange={setImpactDirty} />
        )}
        {section === "dates" && (
          <>
            <Panel>
              <PanelHeader
                title={t("events.occurrences")}
                description={t("events.occurrencesHint")}
              />
              <PanelToolbar>
                {canEditDates && (
                  <Button variant="secondary" onClick={() => navigate(() => setEditing("new"))}>
                    {t("events.addOccurrence")}
                  </Button>
                )}
              </PanelToolbar>
              <AsyncList
                state={queryContent(occurrences, (rows) =>
                  rows.filter((row) => row.event_id === event.id),
                )}
                onRetry={() => occurrences.refetch()}
                label={t("events.occurrences")}
                empty={<EmptyState title={t("events.noOccurrences")} />}
                getKey={(row) => row.id}
                className="ui-plain-list"
              >
                {(item) =>
                  item.status === "loading" ? (
                    <RecordRow pending />
                  ) : (
                    <RecordRow
                      title={
                        <IntervalText
                          start={item.data.starts_at}
                          end={item.data.ends_at}
                          allDayLabel={event.all_day ? t("allDay") : undefined}
                        />
                      }
                      metadata={t(item.data.status === "scheduled" ? "active" : "cancelled")}
                      actions={
                        <>
                          {canCheckTeaching && TeachingImpact && (
                            <NavigationButton
                              size="default"
                              onClick={() => navigate(() => setImpactDate(item.data))}
                            >
                              {t("teaching")}
                            </NavigationButton>
                          )}
                          {canEditDates &&
                            item.data.status === "scheduled" &&
                            Date.parse(item.data.starts_at) > Date.now() && (
                              <Button
                                variant="secondary"
                                onClick={() => navigate(() => setEditing(item.data))}
                              >
                                {t("events.editOccurrence")}
                              </Button>
                            )}
                        </>
                      }
                    />
                  )
                }
              </AsyncList>
              <LoadMore {...occurrences.continuation} />
            </Panel>
            {editable && <EventSeries event={event} editable={editable} />}
          </>
        )}
        {(editable ? section === "registration" : section === "event") && (
          <EventRegistration event={event} editable={editable} onClose={onClose} />
        )}
      </Stack>
      {impactDate && canCheckTeaching && TeachingImpact && (
        <Dialog
          showCancel
          open
          size="wide"
          title={event.title}
          onClose={() => navigate(() => setImpactDate(null))}
        >
          <TeachingImpact
            key={impactDate.id}
            event={{
              ...event,
              occurrence_id: impactDate.id,
              starts_at: impactDate.starts_at,
              ends_at: impactDate.ends_at,
              status: impactDate.status === "cancelled" ? "cancelled" : event.status,
            }}
            onClose={() => setImpactDate(null)}
            onDirtyChange={setImpactDirty}
          />
        </Dialog>
      )}
      {publish && canWrite && event.status === "draft" && (
        <EventPublish event={event} onClose={() => setPublish(false)} onPublished={onClose} />
      )}
      {editing && canEditDates && (
        <OccurrenceForm
          event={event}
          occurrence={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Dialog>
  );
}

function OccurrenceForm({
  event,
  occurrence,
  onClose,
}: {
  event: EventRead;
  occurrence?: OccurrenceRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const [values, set] = useState({
    from: occurrence ? localInstant(occurrence.starts_at) : "",
    to: occurrence ? localInstant(occurrence.ends_at) : "",
    status: occurrence?.status ?? "scheduled",
    reason: "",
  });
  const interval = eventInterval(values.from, values.to);
  const can = usePermissions();
  const Preview = useExtension("calendar.move-preview");
  const ReservationImpact = useExtension("calendar.reservation-impact");
  const future = !!interval && Date.parse(interval.starts_at) > Date.now();
  return (
    <CommandForm
      recoverable
      title={t(occurrence ? "events.editOccurrence" : "events.addOccurrence")}
      values={values}
      onClose={onClose}
      disabled={!future || (!!occurrence && !values.reason.trim())}
      onSubmit={() =>
        occurrence
          ? actions.changeOccurrence(event.id, occurrence.id, {
              ...requireValue(interval),
              status: values.status,
              reason: values.reason.trim(),
              expected_revision: occurrence.revision,
            })
          : actions.addOccurrence(event.id, requireValue(interval))
      }
    >
      <p>{t("events.singleOccurrenceHint")}</p>
      <DateTimeRangePicker
        required
        value={{ from: values.from, to: values.to }}
        onChange={({ from, to }) => set({ ...values, from, to })}
      />
      {!future && values.from && values.to && <p role="alert">{t("events.futureInterval")}</p>}
      {Preview &&
        occurrence &&
        interval &&
        future &&
        values.status === "scheduled" &&
        (values.from !== localInstant(occurrence.starts_at) ||
          values.to !== localInstant(occurrence.ends_at)) && (
          <Preview eventId={event.id} occurrenceId={occurrence.id} {...interval} />
        )}
      {occurrence &&
        interval &&
        future &&
        values.status === "scheduled" &&
        ReservationImpact &&
        (can("reservations.use") || can("reservations.manage")) &&
        (values.from !== localInstant(occurrence.starts_at) ||
          values.to !== localInstant(occurrence.ends_at)) && (
          <ReservationImpact
            id={occurrence.id}
            starts_at={interval.starts_at}
            ends_at={interval.ends_at}
          />
        )}
      {occurrence && (
        <>
          <ChoiceGroup
            label={t("events.status")}
            value={values.status}
            onChange={(status) => set({ ...values, status })}
            options={[
              { value: "scheduled", label: t("active") },
              { value: "cancelled", label: t("cancelled") },
            ]}
          />
          <Textarea
            required
            maxLength={zOccurrenceChange.shape.reason.maxLength ?? undefined}
            label={t("events.reason")}
            value={values.reason}
            onChange={(e) => set({ ...values, reason: e.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
