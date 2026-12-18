import type { EventRead, OccurrenceRead } from "@bod/api-client";

import {
  AsyncList,
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  EmptyState,
  FormNavigation,
  localInstant,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordAttachments,
  RecordRow,
  requireValue,
  Textarea,
  TextContent,
  useAuthUser,
  useExtension,
  useFormNavigation,
  usePermissions,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { type ComponentType, useState } from "react";

import { eventInterval, useEventOccurrences } from "../api";
import { useEventActions } from "../hooks/useEvents";
import { EventPublish } from "./EventPublish";
import { EventRegistration } from "./EventRegistration";
import { EventSeries } from "./EventSeries";
import { EventTime } from "./EventTime";

export function EventDetails(props: Parameters<typeof EventWorkspace>[0]) {
  return (
    <FormNavigation>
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
  const occurrences = useEventOccurrences(event.id);
  const [publish, setPublish] = useState(false);
  const [editing, setEditing] = useState<OccurrenceRead | "new" | null>(null);
  const [impactDirty, setImpactDirty] = useState(false);
  const TeachingImpact = useExtension<
    ComponentType<{ event: EventRead; onDirtyChange?: (dirty: boolean) => void }>
  >("calendar.teaching-impact");
  const canCheckTeaching = editable && (can("timetable.edit") || can("timetable.substitute"));
  const [section, change] = useState("event");
  const navigate = useFormNavigation(impactDirty);
  if (publish) return <EventPublish event={event} onClose={onClose} />;
  if (editing)
    return (
      <OccurrenceForm
        event={event}
        occurrence={editing === "new" ? undefined : editing}
        onClose={() => setEditing(null)}
      />
    );
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={event.title}
          description={<EventTime event={event} />}
          actions={
            <>
              <NavigationButton size="default" onClick={() => navigate(onClose)}>
                {t("events.back")}
              </NavigationButton>
              {editable && can("calendar.write") && !event.occurrence_id && (
                <Button variant="secondary" onClick={() => navigate(onEdit)}>
                  {t("edit")}
                </Button>
              )}
              {editable && can("calendar.write") && event.status === "draft" && (
                <Button onClick={() => navigate(() => setPublish(true))}>
                  {t("events.publish")}
                </Button>
              )}
            </>
          }
        />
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
        {section === "event" && (
          <>
            <DetailList
              items={[
                ...(event.location
                  ? [{ key: "location", label: t("location"), value: event.location }]
                  : []),
                { key: "status", label: t("events.status"), value: t(event.status) },
                ...(event.organizer_name
                  ? [
                      {
                        key: "organizer",
                        label: t("events.organizer"),
                        value: event.organizer_name,
                      },
                    ]
                  : []),
                ...((event.target_groups ?? []).length
                  ? [
                      {
                        key: "groups",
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
              editable={editable && can("calendar.write")}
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
              actions={
                editable &&
                event.status !== "cancelled" && (
                  <Button onClick={() => navigate(() => setEditing("new"))}>
                    {t("events.addOccurrence")}
                  </Button>
                )
              }
            />
            <AsyncList
              state={queryContent(occurrences)}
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
                    title={<DateText value={item.data.starts_at} includeTime />}
                    actions={
                      editable &&
                      Date.parse(item.data.starts_at) > Date.now() && (
                        <Button
                          variant="secondary"
                          onClick={() => navigate(() => setEditing(item.data))}
                        >
                          {t("events.editOccurrence")}
                        </Button>
                      )
                    }
                  >
                    <DetailList
                      layout="columns"
                      items={[
                        {
                          key: "end",
                          label: t("ends"),
                          value: <DateText value={item.data.ends_at} includeTime />,
                        },
                        {
                          key: "status",
                          label: t("events.status"),
                          value: t(item.data.status === "scheduled" ? "active" : "cancelled"),
                        },
                      ]}
                    />
                  </RecordRow>
                )
              }
            </AsyncList>
            <Pagination
              offset={occurrences.offset}
              count={occurrences.data?.length ?? 0}
              pending={occurrences.isFetching}
              onChange={occurrences.setOffset}
            />
          </Panel>
          {editable && <EventSeries event={event} editable={editable} />}
        </>
      )}
      {(editable ? section === "registration" : section === "event") && (
        <EventRegistration event={event} editable={editable} onClose={onClose} />
      )}
    </div>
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
  const ReservationImpact = useExtension<
    ComponentType<{ id: string; starts_at: string; ends_at: string }>
  >("calendar.reservation-impact");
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
      <div className="ui-form-grid">
        <DateTimePicker
          required
          label={t("starts")}
          value={values.from}
          onChange={(from) => set({ ...values, from })}
        />
        <DateTimePicker
          required
          label={t("ends")}
          value={values.to}
          onChange={(to) => set({ ...values, to })}
        />
      </div>
      {!future && values.from && values.to && <p role="alert">{t("events.futureInterval")}</p>}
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
            maxLength={1000}
            label={t("events.reason")}
            value={values.reason}
            onChange={(e) => set({ ...values, reason: e.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
