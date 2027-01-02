import type { LiveProgress, StudentLiveRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  BackButton,
  ErrorState,
  LoadingState,
  Logo,
  NavigationButton,
  ProgressMeter,
  useScrollEdges,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Maximize,
  Minimize,
  QrCode,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { activityQueries } from "../../api";
import { useGameSound } from "../hooks/useGameSound";
import { useLiveAnswer } from "../hooks/useLiveAnswer";
import { useLiveClock } from "../hooks/useLiveClock";
import { AnswerBoard } from "./AnswerBoard";
import { LiveInvite } from "./LiveInvite";
import { LiveScene } from "./LiveScene";
import { Orbit } from "./Orbit";
import { Standings } from "./Standings";

type Props = { onClose: () => void; children?: ReactNode; auto?: boolean; countdown?: number } & (
  | { host: LiveProgress; student?: never }
  | { student: StudentLiveRead; host?: never }
);

// pro spolecnou projekci aktivity, osobni ovladani nech mimo projekci.
export function Projection({
  host,
  student,
  onClose,
  children,
  auto = false,
  countdown = 0,
}: Props) {
  const { t } = useTranslation("assignments");
  const session = student ?? host.session;
  const { id, status, question_index: index } = session;
  const stage = useRef<HTMLDivElement>(null);
  const stageRef = useScrollEdges(stage);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [invitePhase, setInvitePhase] = useState("");
  const [boardRound, setBoardRound] = useState("");
  const [completedIntro, setCompletedIntro] = useState("");
  const projected = useQuery(
    activityQueries.projection(id, !!host || expanded || status === "completed"),
  );
  // obe cteni mohou dorazit v jinem poradi, nemichame obsah ruznych kol
  const shared =
    projected.data?.status === status && projected.data.question_index === index
      ? projected.data
      : undefined;
  const state = student ?? shared;
  const player = useLiveAnswer(student);
  const { remaining, duration } = useLiveClock(
    status === "open" ? session.question_closes_at : null,
  );
  const phase =
    status !== "open"
      ? status
      : !remaining
        ? "closed"
        : player.accepted != null
          ? "locked"
          : "open";
  const correct = student?.own_correct;
  const scored = correct === true || correct === false;
  const cue = phase === "revealed" && scored ? (correct ? "hit" : "miss") : phase;
  const sound = useGameSound(countdown ? "open" : cue, countdown || remaining);
  const round = `${id}:${index}`;
  const reveal = phase === "revealed";
  const intro = reveal && completedIntro !== round;
  const done = phase === "completed";
  const waiting = phase === "lobby" || phase === "started";
  const mood = done
    ? "completed"
    : phase === "locked"
      ? "locked"
      : phase === "closed"
        ? "thinking"
        : reveal && scored
          ? correct
            ? "hit"
            : "miss"
          : "ready";
  const points = student?.own_game_points;
  const message = t(`game.${cue}`);
  const summary = state?.revealed_correct_option;
  const step = `${round}:${phase}`;
  const invite = !!host && !done && !countdown && (waiting || invitePhase === step);
  const table = (host || expanded || done) && (reveal || done) ? shared?.leaderboard : null;
  const showRanking = auto && reveal && !intro && !!table?.length && !countdown;
  useEffect(() => {
    if (!showRanking) return;
    const timer = window.setTimeout(() => setBoardRound(round), 4500);
    return () => window.clearTimeout(timer);
  }, [showRanking, round]);
  const board = !!table?.length && boardRound === round;
  const count = host ?? (expanded ? shared : undefined);
  const participation =
    count &&
    t("activity.participation", {
      answers: count.response_count,
      participants: count.participant_count,
    });
  const scene = invite
    ? "invite"
    : countdown
      ? "countdown"
      : (done && table?.length) || (board && !intro)
        ? "podium"
        : phase === "open" || (reveal && !intro)
          ? "question"
          : "interlude";

  useEffect(() => {
    if (!intro) return;
    const timeout = window.setTimeout(() => setCompletedIntro(round), 1900);
    return () => window.clearTimeout(timeout);
  }, [intro, round]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return (
    <div
      className="live-stage"
      ref={stageRef}
      data-scene={scene}
      data-beat={countdown || undefined}
    >
      <div className="live-toolbar">
        {fullscreen && <BackButton iconOnly label={t("back")} onClick={onClose} />}
        <span className="live-label">
          <Logo className="live-brand" aria-hidden="true" />
          {invite ? t("activity.live") : (host?.title ?? t("activity.live"))}
        </span>
        {!countdown && count && (waiting || done) && (
          <span className="live-count">
            <Users aria-hidden="true" />
            <strong key={count.participant_count}>
              {t("game.players", { count: count.participant_count })}
            </strong>
          </span>
        )}
        {host && !waiting && !countdown && !done && (
          <NavigationButton
            aria-label={t(invite ? "game.hideQr" : "game.showQr")}
            aria-pressed={invite}
            onClick={() => setInvitePhase(invite ? "" : step)}
          >
            <QrCode />
          </NavigationButton>
        )}
        {typeof AudioContext !== "undefined" && (
          <NavigationButton
            aria-label={t(sound.enabled ? "game.mute" : "game.sound")}
            aria-pressed={sound.enabled}
            onClick={sound.toggle}
          >
            {sound.enabled ? <Volume2 /> : <VolumeX />}
          </NavigationButton>
        )}
        {document.fullscreenEnabled && (
          <NavigationButton
            aria-label={t(fullscreen ? "game.exit" : "game.full")}
            onClick={() => {
              const request = fullscreen
                ? document.exitFullscreen()
                : stage.current?.requestFullscreen();
              void request?.catch(() =>
                setFullscreen(document.fullscreenElement === stage.current),
              );
            }}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </NavigationButton>
        )}
      </div>
      <div className="live-hud">
        {!!countdown && <strong>{t("activity.questionNumber", { number: index + 2 })}</strong>}
        {!countdown && index >= 0 && !done && !waiting && (
          <strong>
            {t("activity.questionNumber", { number: index + 1 })}
            {host ? ` / ${host.question_count}` : ""}
          </strong>
        )}
        {host && !waiting && !done && !countdown && host.question_count > 0 && (
          <ProgressMeter
            label={t("activity.questionNumber", { number: index + 1 })}
            value={index + 1}
            max={host.question_count}
          />
        )}
        {!countdown && count && !waiting && !done && (
          <span>
            <Users aria-hidden="true" />
            <span className="live-participation">
              {participation}
              {phase === "open" && count.participant_count > 0 && participation && (
                <ProgressMeter
                  label={participation}
                  value={count.response_count}
                  max={count.participant_count}
                />
              )}
            </span>
          </span>
        )}
        {status === "open" && remaining > 0 && (
          <span role="timer" className="live-time" data-rush={remaining <= 5}>
            <svg aria-hidden="true" viewBox="0 0 40 40">
              <circle
                cx="20"
                cy="20"
                r="16"
                key={session.question_closes_at}
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - remaining / duration}
                style={{ animationDuration: `${duration}s` }}
              />
            </svg>
            <strong key={remaining <= 5 ? remaining : "time"}>
              {t("game.time", {
                minutes: Math.floor(remaining / 60),
                seconds: String(remaining % 60).padStart(2, "0"),
              })}
            </strong>
          </span>
        )}
      </div>
      <LiveScene phase={invite ? "invite" : `${step}:${intro}:${!!countdown}`}>
        {host && projected.isError && (
          <ErrorState error={projected.error} onRetry={() => projected.refetch()} />
        )}
        {host && invite ? (
          <LiveInvite title={host.title} id={id} code={host.session.join_code} />
        ) : countdown ? (
          <div className="live-interlude" role="status">
            <Orbit mood="ready" number={countdown} />
          </div>
        ) : phase === "open" ? (
          state ? (
            <AnswerBoard state={state} results={false} player={student ? player : undefined} />
          ) : (
            !projected.isError && <LoadingState />
          )
        ) : reveal && !intro && state ? (
          <>
            <div className="live-outcome" role="status" data-mood={mood}>
              {message}
              {points != null && <strong>{t("game.score", { count: points })}</strong>}
            </div>
            {board && table ? (
              <Standings rows={table} />
            ) : (
              <AnswerBoard state={state} results player={student ? player : undefined} />
            )}
            {!!table?.length && (
              <div className="live-tools">
                <NavigationButton size="default" onClick={() => setBoardRound(board ? "" : round)}>
                  {board ? <ArrowLeft /> : <Trophy />}
                  {t(board ? "game.results" : "game.board")}
                </NavigationButton>
              </div>
            )}
          </>
        ) : (
          <div className="live-interlude" data-mood={mood}>
            {!(done && table?.length) && <Orbit mood={mood} />}
            <div role="status" className="live-headline">
              <h2>{message}</h2>
              {intro && points != null && (
                <strong className="live-points">{t("game.score", { count: points })}</strong>
              )}
            </div>
            {done && !!table?.length && <Standings rows={table} />}
            {student && waiting && <p>{t("activity.waiting")}</p>}
            {player.accepted != null && !intro && (
              <p>{t("activity.yourAnswer", { answer: player.accepted })}</p>
            )}
            {phase === "locked" && <p>{t("game.lockedHint")}</p>}
            {phase === "closed" && <p>{t("game.closedHint")}</p>}
            {intro && (
              <NavigationButton size="default" onClick={() => setCompletedIntro(round)}>
                {t("game.results")}
                <ArrowRight />
              </NavigationButton>
            )}
            {done && summary && <p>{t("activity.correctAnswer", { answer: summary })}</p>}
            {done && points != null && <p>{t("game.last", { count: points })}</p>}
          </div>
        )}
      </LiveScene>
      {student && (expanded || done) && projected.isError && (
        <ErrorState error={projected.error} onRetry={() => projected.refetch()} />
      )}
      {student && !done && (
        <div className="live-tools">
          <NavigationButton
            size="default"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <Users />
            {t(expanded ? "activity.hideProjection" : "activity.showProjection")}
          </NavigationButton>
        </div>
      )}
      {children}
    </div>
  );
}
