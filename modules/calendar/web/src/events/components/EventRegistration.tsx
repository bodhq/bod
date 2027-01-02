import type { EventRead, RegistrationParticipant, SettingsRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  CommandForm,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordRow,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { registrationQueries, useRegistrationParticipants } from "../api";
import { useEventActions } from "../hooks/useEvents";

export function EventRegistration({
  event,
  editable,
  onClose,
}: {
  event: EventRead;
  editable: boolean;
  onClose: () => void;
}) {
  const user = useAuthUser();
  const student = (user?.active_context ?? user?.active_role) === "student";
  if (editable) return <RegistrationManagement event={event} />;
  if (student && event.status === "active")
    return <StudentRegistration event={event} onClose={onClose} />;
  return null;
}

function RegistrationManagement({ event }: { event: EventRead }) {
  const { t } = useTranslation("calendar");
  const query = useQuery(registrationQueries.settings(event.id));
  const list = useRegistrationParticipants(event.id, !!query.data);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<RegistrationParticipant | null>(null);
  const future = Date.parse(event.starts_at) > Date.now() && event.status !== "cancelled";
  const overlay = editing && query.isSuccess && (
    <RegistrationSettings event={event} settings={query.data} onClose={() => setEditing(false)} />
  );
  return (
    <Panel>
      {overlay}
      <PanelHeader title={t("events.registration")} description={t("events.waitingHint")} />
      <PanelToolbar>
        {future && query.isSuccess && (
          <Button onClick={() => setEditing(true)}>
            {t(query.data ? "events.editCapacity" : "events.enableRegistration")}
          </Button>
        )}
      </PanelToolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data ? (
        <EmptyState title={t("events.noRegistration")} />
      ) : (
        <>
          <DetailList
            items={[{ key: "capacity", label: t("events.capacity"), value: query.data.capacity }]}
          />
          <AsyncList
            state={queryContent(list)}
            onRetry={() => list.refetch()}
            label={t("events.participants")}
            empty={<EmptyState title={t("events.noParticipants")} />}
            getKey={(row) => row.id}
            className="ui-plain-list"
          >
            {(item) =>
              item.status === "loading" ? (
                <RecordRow pending />
              ) : (
                <RecordRow
                  title={item.data.student_name}
                  badge={
                    <Badge kind="status">{t(`events.registration.${item.data.status}`)}</Badge>
                  }
                  actions={
                    future &&
                    item.data.status !== "cancelled" && (
                      <Button
                        variant="secondary"
                        tone="danger"
                        onClick={() => setRemoving(item.data)}
                      >
                        {t("events.removeParticipant")}
                      </Button>
                    )
                  }
                ></RecordRow>
              )
            }
          </AsyncList>
          <LoadMore {...list.continuation} />
        </>
      )}
      {removing && (
        <CancelParticipant event={event} participant={removing} onClose={() => setRemoving(null)} />
      )}
    </Panel>
  );
}

function RegistrationSettings({
  event,
  settings,
  onClose,
}: {
  event: EventRead;
  settings: SettingsRead | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const [capacity, setCapacity] = useState(settings?.capacity ?? 30);
  return (
    <CommandForm
      recoverable
      title={t("events.editCapacity")}
      values={capacity}
      onClose={onClose}
      disabled={!Number.isInteger(capacity) || capacity < 1 || capacity > 10000}
      onSubmit={() =>
        actions.setRegistration(
          event.id,
          { capacity, expected_revision: settings?.revision ?? event.revision },
          !!settings,
        )
      }
    >
      <p>{t("events.waitingHint")}</p>
      <Input
        required
        type="number"
        min={1}
        max={10000}
        label={t("events.capacity")}
        value={capacity}
        onChange={(e) => setCapacity(Number(e.target.value))}
      />
    </CommandForm>
  );
}

function CancelParticipant({
  event,
  participant,
  onClose,
}: {
  event: EventRead;
  participant: RegistrationParticipant;
  onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t("events.removeParticipant")}
      submitLabel={t("events.removeParticipant")}
      submitTone="danger"
      values={participant.id}
      onClose={onClose}
      onSubmit={() => actions.cancelParticipant(event.id, participant.student_id)}
    >
      <p>{participant.student_name}</p>
      <p>{t("events.waitingHint")}</p>
    </CommandForm>
  );
}

function StudentRegistration({ event, onClose }: { event: EventRead; onClose: () => void }) {
  const { t } = useTranslation("calendar");
  const query = useQuery(registrationQueries.own(event.id));
  const actions = useEventActions();
  const [version, setVersion] = useState(0);
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error && query.data === undefined)
    return (
      <Panel>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  if (!query.data)
    return (
      <Panel>
        <PanelHeader title={t("events.registration")} />
        <EmptyState title={t("events.noRegistration")} />
      </Panel>
    );
  const state = query.data;
  const joined = state.my_status === "registered" || state.my_status === "waiting";
  return (
    <CommandForm
      presentation="inline"
      key={version}
      recoverable
      title={t("events.registration")}
      values={state.my_status}
      onClose={onClose}
      submitLabel={t(joined ? "events.leave" : "events.join")}
      submitTone={joined ? "danger" : undefined}
      disabled={!state.registration_open || query.isError || query.isFetching}
      onSubmit={() => (joined ? actions.leave(event.id) : actions.join(event.id))}
      onSaved={() => {
        void query.refetch().then((result) => {
          if (!result.error) setVersion((value) => value + 1);
        });
      }}
    >
      {query.error && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      <DetailList
        layout="columns"
        items={[
          { key: "capacity", label: t("events.capacity"), value: state.capacity },
          { key: "registered", label: t("events.registeredCount"), value: state.registered_count },
          { key: "waiting", label: t("events.waitingCount"), value: state.waiting_count },
          {
            key: "status",
            label: t("events.myRegistration"),
            value: (
              <Badge kind="status">
                {state.my_status
                  ? t(`events.registration.${state.my_status}`)
                  : t("events.notRegistered")}
              </Badge>
            ),
          },
          ...(state.my_waiting_position
            ? [
                {
                  key: "position",
                  label: t("events.waitingPosition"),
                  value: state.my_waiting_position,
                },
              ]
            : []),
        ]}
      />
      <p>{t("events.waitingHint")}</p>
      {!state.registration_open && <p>{t("events.registrationClosed")}</p>}
    </CommandForm>
  );
}
