import type { ControlLive, LiveProgress } from "@bod/api-client";

import { zControlLive } from "@bod/api-client/zod.gen";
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
  requireValue,
  usePagedRows,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Flag, KeyRound, Pause, Play, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { useAutoRound } from "../hooks/useAutoRound";
import { LiveFailure } from "./LiveFailure";
import { Projection } from "./Projection";

type HostAction = ControlLive["action"] | "code";

const durationSchema = zControlLive.shape.duration_seconds.unwrap().unwrap();
const durationRange = {
  min: requireValue(durationSchema.minValue),
  max: requireValue(durationSchema.maxValue),
};

export function LiveHost({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.host(id));
  const [participants, setParticipants] = useState(false);
  const [countdown, setCountdown] = useState<{ revision: string; value: number }>();
  const [duration, setDuration] = useState("30");
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    function pause() {
      if (document.hidden) {
        setAuto(false);
        setCountdown(undefined);
      }
    }
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);
  useEffect(() => {
    if (query.error) setAuto(false);
  }, [query.error]);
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
    <Projection auto={auto} host={state} countdown={secondsLeft} onClose={onClose}>
      <div className="live-dock">
        {!completed && (
          <HostControls
            key={state.session.revision}
            state={state}
            auto={auto}
            setAuto={setAuto}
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
      </div>
      {participants && <HostParticipants id={id} completed={completed} />}
    </Projection>
  );
}

function HostControls({
  state,
  auto,
  setAuto,
  counting,
  setCountdown,
  duration,
  setDuration,
  refresh,
}: {
  state: LiveProgress;
  auto: boolean;
  setAuto: (active: boolean) => void;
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
    onError: () => {
      setCountdown(0);
      setAuto(false);
    },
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
  const clearCountdown = useCallback(() => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
  }, []);
  useEffect(() => {
    const pause = () => {
      if (document.hidden) clearCountdown();
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      clearCountdown();
    };
  }, [clearCountdown]);
  function beginCountdown() {
    if (timers.current.length) return;
    setCountdown(3);
    timers.current = [2, 1, 0].map((value) =>
      window.setTimeout(
        () => {
          if (document.hidden) return;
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
  const valid =
    Number.isInteger(seconds) && seconds >= durationRange.min && seconds <= durationRange.max;
  const canOpen = allowed.includes("open");
  const next = allowed.find((action) => action !== "finish");
  // Observe the projection cache without starting a second poll.
  const projection = useQuery({ ...activityQueries.projection(session.id, true), enabled: false });
  const ready =
    session.status !== "revealed" ||
    (projection.data?.status === "revealed" &&
      projection.data.question_index === session.question_index);
  useEffect(() => {
    if (projection.error) setAuto(false);
  }, [projection.error, setAuto]);
  const remaining = useAutoRound(
    state,
    auto && ready && !counting && !blocked && !finishing && !step.isError,
    (action) => {
      if (action === "open") {
        if (valid) beginCountdown();
        else setAuto(false);
      } else run(action);
    },
  );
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
            setAuto(false);
            setCountdown(0);
          }}
        >
          {t("game.stop")}
        </Button>
      </div>
    );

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
            {canOpen && (
              <div className="live-timing">
                <div className="live-duration">
                  <Input
                    label={t("host.duration")}
                    type="number"
                    min={durationRange.min}
                    max={durationRange.max}
                    step={1}
                    required
                    disabled={blocked}
                    value={duration}
                    onChange={(event) => {
                      setAuto(false);
                      setDuration(event.target.value);
                    }}
                  />
                </div>
                <div className="live-presets">
                  {[15, 30, 60].map((value) => (
                    <NavigationButton
                      key={value}
                      size="default"
                      disabled={blocked}
                      aria-pressed={seconds === value}
                      onClick={() => setDuration(String(value))}
                    >
                      {t("host.seconds", { value })}
                    </NavigationButton>
                  ))}
                </div>
              </div>
            )}
            {remaining != null && (
              <span className="live-next">
                {t(canOpen ? "host.nextIn" : "host.endIn", { value: remaining })}
              </span>
            )}
            {(canOpen || next !== "start") && (
              <Button
                variant="secondary"
                disabled={blocked || (!auto && canOpen && !valid)}
                onClick={() => {
                  setAuto(!auto);
                  if (
                    !auto &&
                    canOpen &&
                    (session.status === "lobby" || session.status === "started")
                  )
                    beginCountdown();
                }}
              >
                {auto ? <Pause /> : <Play />}
                {t(auto ? "host.pauseAuto" : "host.auto")}
              </Button>
            )}
            {next && (
              <Button
                size="lg"
                isLoading={step.isPending && step.variables === next}
                disabled={blocked || (next === "open" && !valid)}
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
                onClick={() => {
                  setAuto(false);
                  setFinishing(true);
                }}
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
