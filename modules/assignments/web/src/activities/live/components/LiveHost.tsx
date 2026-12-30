import type { ControlLive, LiveProgress } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  isUncertainCommandError,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  usePagedRows,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Flag, KeyRound, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { LiveFailure } from "./LiveFailure";
import { Projection } from "./Projection";

type HostAction = ControlLive["action"] | "code";

export function LiveHost({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.host(id));
  const [participants, setParticipants] = useState(false);
  const [countdown, setCountdown] = useState<{ revision: string; value: number }>();
  const [duration, setDuration] = useState("30");
  if (query.isPending)
    return (
      <Panel>
        <LoadingState layout="detail" />
      </Panel>
    );
  if (query.error)
    return <LiveFailure error={query.error} onRetry={() => query.refetch()} onClose={onClose} />;
  const state = query.data;
  const secondsLeft = countdown?.revision === state.session.revision ? countdown.value : 0;
  const completed = state.session.status === "completed";
  return (
    <Projection host={state} countdown={secondsLeft} onClose={onClose}>
      {!completed && (
        <HostControls
          key={state.session.revision}
          state={state}
          counting={secondsLeft > 0}
          setCountdown={(value) => setCountdown({ revision: state.session.revision, value })}
          duration={duration}
          setDuration={setDuration}
          refresh={() => query.refetch()}
        />
      )}
      <div className="live-tools">
        <NavigationButton
          size="default"
          aria-expanded={participants}
          onClick={() => setParticipants(!participants)}
        >
          <Users />
          {t(participants ? "host.hideParticipants" : "host.participants")}
        </NavigationButton>
      </div>
      {participants && <HostParticipants id={id} completed={completed} />}
    </Projection>
  );
}

function HostControls({
  state,
  counting,
  setCountdown,
  duration,
  setDuration,
  refresh,
}: {
  state: LiveProgress;
  counting: boolean;
  setCountdown: (value: number) => void;
  duration: string;
  setDuration: (value: string) => void;
  refresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const { session, allowed_actions: allowed } = state;
  const [finishing, setFinishing] = useState(false);
  const running = useRef(false);
  const seconds = Number(duration);
  const send = (action: HostAction) =>
    action === "code"
      ? actions.joinCode(session.id, session.revision)
      : actions.control(session.id, {
          action,
          expected_revision: session.revision,
          ...(action === "open" ? { duration_seconds: seconds } : {}),
        });
  const step = useMutation({
    mutationFn: send,
    retry: false,
    onSuccess: refresh,
    onError: () => setCountdown(0),
    onSettled: () => {
      running.current = false;
    },
  });
  const uncertain = step.isError && isUncertainCommandError(step.error);
  const blocked = step.isPending || step.isSuccess;
  function run(action: HostAction) {
    if (running.current || blocked || (uncertain && step.variables !== action)) return;
    running.current = true;
    step.mutate(action);
  }
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
    },
    [],
  );
  function clearCountdown() {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
  }
  function beginCountdown() {
    if (timers.current.length) return;
    setCountdown(3);
    timers.current = [2, 1, 0].map((value) =>
      window.setTimeout(
        () => {
          if (value) setCountdown(value);
          else {
            clearCountdown();
            run("open");
          }
        },
        (3 - value) * 1000,
      ),
    );
  }
  if (counting)
    return (
      <div className="live-controls">
        <Button
          isLoading={blocked}
          onClick={() => {
            clearCountdown();
            run("open");
          }}
        >
          {t("game.openNow")}
        </Button>
        <Button
          variant="secondary"
          disabled={blocked}
          onClick={() => {
            clearCountdown();
            setCountdown(0);
          }}
        >
          {t("game.stop")}
        </Button>
      </div>
    );
  const next = allowed.find((action) => action !== "finish");
  return (
    <>
      {step.isError && <ErrorState error={step.error} />}
      <div className="live-controls">
        {uncertain ? (
          <Button onClick={() => run(step.variables)}>{t("game.verify")}</Button>
        ) : (
          <>
            {!session.join_code && (
              <Button variant="secondary" disabled={blocked} onClick={() => run("code")}>
                <KeyRound />
                {t("host.action.code")}
              </Button>
            )}
            {next === "open" && (
              <div className="live-duration">
                <Input
                  label={t("host.duration")}
                  type="number"
                  min={5}
                  max={3600}
                  step={1}
                  required
                  disabled={blocked}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                />
              </div>
            )}
            {next && (
              <Button
                size="lg"
                isLoading={step.isPending && step.variables === next}
                disabled={
                  blocked ||
                  (next === "open" && (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600))
                }
                onClick={() => (next === "open" ? beginCountdown() : run(next))}
              >
                {t(
                  next === "open" && session.question_index < 0
                    ? "host.firstQuestion"
                    : `host.action.${next}`,
                )}
                <ArrowRight />
              </Button>
            )}
            {allowed.includes("finish") && (
              <Button
                variant={next ? "secondary" : "primary"}
                tone={next ? "danger" : undefined}
                disabled={blocked}
                onClick={() => setFinishing(true)}
              >
                <Flag />
                {t("host.action.finish")}
              </Button>
            )}
          </>
        )}
      </div>
      {finishing && (
        <CommandForm
          recoverable
          title={t("host.action.finish")}
          submitTone="danger"
          values={session.revision}
          onClose={() => setFinishing(false)}
          submitLabel={t("host.action.finish")}
          onSubmit={() => send("finish")}
        >
          <p>{t("host.hint.finish")}</p>
        </CommandForm>
      )}
    </>
  );
}

function HostParticipants({ id, completed }: { id: string; completed: boolean }) {
  const { t } = useTranslation("assignments");

  const query = usePagedRows(
    (offset) => ({
      ...activityQueries.participants(id, offset, true),
      ...(completed ? { refetchInterval: false as const } : {}),
    }),
    30,
  );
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
          <LoadMore {...query.continuation} />
        </>
      )}
    </Panel>
  );
}
