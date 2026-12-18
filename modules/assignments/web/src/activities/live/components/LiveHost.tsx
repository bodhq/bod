import type { ControlLive, LiveRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  isUncertainCommandError,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { Projection } from "./Projection";

type HostAction = ControlLive["action"] | "code";

export function LiveHost({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.host(id));
  const version = useQuery(activityQueries.teacher(query.data?.session.version_id ?? ""));
  const [editing, setEditing] = useState<{ action: HostAction; session: LiveRead } | null>(null);
  const [projection, setProjection] = useState(false);
  const [participants, setParticipants] = useState(false);
  if (editing && (!query.error || isUncertainCommandError(query.error)))
    return (
      <HostCommand
        key={`${id}:${editing.action}`}
        session={editing.session}
        currentRevision={query.data?.session.revision ?? editing.session.revision}
        action={editing.action}
        onClose={() => setEditing(null)}
      />
    );
  if (query.isPending)
    return (
      <Panel>
        <LoadingState layout="detail" />
      </Panel>
    );
  if (query.error)
    return (
      <Panel className="ui-stack">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
        <div className="page-actions">
          <NavigationButton size="default" onClick={onClose}>
            {t("back")}
          </NavigationButton>
        </div>
      </Panel>
    );
  const state = query.data;
  const session = state.session;
  const known = version.data;
  const lastQuestion = !!known && session.question_index >= known.questions.length - 1;
  const available: HostAction[] =
    session.status === "lobby"
      ? ["start", "finish"]
      : session.status === "started" || session.status === "revealed"
        ? lastQuestion
          ? ["finish"]
          : ["open", "finish"]
        : session.status === "open"
          ? ["close"]
          : session.status === "closed"
            ? ["reveal", "finish"]
            : [];
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={known?.title ?? t("host.title")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {t("back")}
            </NavigationButton>
          }
        />
        <DetailList
          items={[
            { key: "status", label: t("status"), value: t(`activity.live.${session.status}`) },
            {
              key: "created",
              label: t("host.created"),
              value: <DateText value={session.created_at} includeTime />,
            },
            {
              key: "participation",
              label: t("host.responses"),
              value: t("activity.participation", {
                answers: state.response_count,
                participants: state.participant_count,
              }),
            },
            ...(session.question_index >= 0
              ? [
                  {
                    key: "question",
                    label: t("host.currentQuestion"),
                    value: known
                      ? t("host.questionProgress", {
                          current: session.question_index + 1,
                          total: known.questions.length,
                        })
                      : session.question_index + 1,
                  },
                ]
              : []),
            ...(session.question_closes_at && session.status === "open"
              ? [
                  {
                    key: "closes",
                    label: t("activity.closesAt"),
                    value: <DateText value={session.question_closes_at} includeTime />,
                  },
                ]
              : []),
            ...(session.join_code && session.status !== "completed"
              ? [
                  {
                    key: "code",
                    label: t("activity.joinCode"),
                    value: <code>{session.join_code}</code>,
                  },
                ]
              : []),
          ]}
        />
        {session.status !== "completed" && <p>{t("host.progressHint")}</p>}
        <div className="page-actions">
          {available.map((next, index) => (
            <Button
              key={next}
              variant={index === 0 ? "primary" : "secondary"}
              tone={next === "finish" ? "danger" : undefined}
              onClick={() => setEditing({ action: next, session })}
            >
              {t(
                next === "open" && session.question_index < 0
                  ? "host.firstQuestion"
                  : `host.action.${next}`,
              )}
            </Button>
          ))}
          {!session.join_code && session.status !== "completed" && (
            <Button variant="secondary" onClick={() => setEditing({ action: "code", session })}>
              {t("host.action.code")}
            </Button>
          )}
          <Button
            variant="secondary"
            aria-expanded={projection}
            onClick={() => setProjection((value) => !value)}
          >
            {t(projection ? "activity.hideProjection" : "activity.showProjection")}
          </Button>
          <Button
            variant="secondary"
            aria-expanded={participants}
            onClick={() => setParticipants((value) => !value)}
          >
            {t(participants ? "host.hideParticipants" : "host.participants")}
          </Button>
        </div>
      </Panel>
      {projection && <Projection id={id} />}
      {participants && <HostParticipants id={id} completed={session.status === "completed"} />}
    </div>
  );
}

function HostCommand({
  session,
  currentRevision,
  action,
  onClose,
}: {
  session: LiveRead;
  currentRevision: string;
  action: HostAction;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const [original] = useState(session);
  const [duration, setDuration] = useState("30");
  const stale = currentRevision !== original.revision;
  const seconds = Number(duration);
  const label = t(
    action === "open" && original.question_index < 0
      ? "host.firstQuestion"
      : `host.action.${action}`,
  );
  return (
    <CommandForm
      recoverable
      title={label}
      submitLabel={label}
      submitTone={action === "finish" ? "danger" : undefined}
      values={{ action, duration }}
      onClose={onClose}
      disabled={
        stale ||
        (action === "open" && (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600))
      }
      onSubmit={() =>
        action === "code"
          ? actions.joinCode(original.id, original.revision)
          : actions.control(original.id, {
              expected_revision: original.revision,
              action,
              ...(action === "open" ? { duration_seconds: seconds } : {}),
            })
      }
    >
      <p>{t(`host.hint.${action}`)}</p>
      {stale && <p role="alert">{t("host.changed")}</p>}
      {action === "open" && (
        <Input
          label={t("host.duration")}
          type="number"
          min={5}
          max={3600}
          step={1}
          required
          value={duration}
          onChange={(event) => setDuration(event.target.value)}
        />
      )}
    </CommandForm>
  );
}

function HostParticipants({ id, completed }: { id: string; completed: boolean }) {
  const { t } = useTranslation("assignments");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    ...activityQueries.participants(id, offset, true),
    ...(completed ? { refetchInterval: false as const } : {}),
  });
  return (
    <Panel>
      <PanelHeader title={t("host.participants")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {!query.data.length ? (
            <EmptyState title={t("host.noParticipants")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.map((row) => (
                <RecordRow key={row.student_id} title={row.name}>
                  <p>
                    {t("host.joined")}
                    <DateText value={row.joined_at} includeTime />
                  </p>
                </RecordRow>
              ))}
            </ul>
          )}
          <Pagination
            offset={offset}
            count={query.data.length}
            pageSize={30}
            pending={query.isFetching}
            onChange={setOffset}
          />
        </>
      )}
    </Panel>
  );
}
