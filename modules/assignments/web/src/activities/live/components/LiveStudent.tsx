import type { StudentLiveRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { Projection } from "./Projection";

export function LiveStudent({
  id,
  joined,
  onJoined,
  onClose,
}: {
  id: string;
  joined: boolean;
  onJoined: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const query = useQuery(activityQueries.live(id, joined));
  const [projection, setProjection] = useState(false);
  if (!joined)
    return (
      <CommandForm
        recoverable
        title={t("activity.live")}
        values={id}
        onClose={onClose}
        submitLabel={t("activity.join")}
        onSubmit={() => actions.join(id)}
        onSaved={onJoined}
      >
        <p>{t("activity.joinLinkHint")}</p>
      </CommandForm>
    );
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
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
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("activity.live")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {t("back")}
            </NavigationButton>
          }
        />
        <p role="status">{t(`activity.live.${state.status}`)}</p>
        {state.question && (
          <p>{t("activity.questionNumber", { number: state.question_index + 1 })}</p>
        )}
        {state.question_closes_at && state.status === "open" && (
          <p>
            {t("activity.closesAt")}
            {": "}
            <DateText value={state.question_closes_at} includeTime />
          </p>
        )}
        {state.status === "lobby" || state.status === "started" ? (
          <EmptyState title={t("activity.waiting")} />
        ) : null}
        {state.own_answer !== null && (
          <p>{t("activity.yourAnswer", { answer: state.own_answer })}</p>
        )}
        {state.revealed_correct_option !== null && (
          <p>{t("activity.correctAnswer", { answer: state.revealed_correct_option })}</p>
        )}
        {state.own_correct !== null && (
          <p>{t(state.own_correct ? "activity.correct" : "activity.incorrect")}</p>
        )}
        {state.own_game_points !== null && state.own_game_points !== undefined && (
          <p>{t("activity.gamePoints", { count: state.own_game_points })}</p>
        )}
        <div className="page-actions">
          <Button
            variant="secondary"
            aria-expanded={projection}
            onClick={() => setProjection((value) => !value)}
          >
            {t(projection ? "activity.hideProjection" : "activity.showProjection")}
          </Button>
        </div>
      </Panel>
      {state.question && state.status === "open" && state.own_answer === null ? (
        <LiveAnswer
          key={state.question_index}
          id={id}
          state={state}
          onSent={() => {
            void query.refetch();
          }}
        />
      ) : state.question ? (
        <Panel>
          <PanelHeader title={state.question.prompt} />
          <ul>
            {state.question.options.map((option) => (
              <li key={option}>{option}</li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {projection && <Projection id={id} />}
    </div>
  );
}

function LiveAnswer({
  id,
  state,
  onSent,
}: {
  id: string;
  state: StudentLiveRead;
  onSent: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const [answer, setAnswer] = useState("");
  const [sent, setSent] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const expired = !state.question_closes_at || Date.parse(state.question_closes_at) <= now;
  if (!state.question) return null;
  if (sent)
    return (
      <Panel>
        <p role="status">{t("activity.answerReceived")}</p>
      </Panel>
    );
  return (
    <CommandForm
      recoverable
      title={state.question.prompt}
      values={answer}
      onClose={() => setAnswer("")}
      submitLabel={t("activity.sendAnswer")}
      disabled={!answer || expired}
      onSubmit={() => actions.answer(id, { question_index: state.question_index, answer })}
      onSaved={() => {
        setSent(true);
        onSent();
      }}
    >
      <ChoiceGroup
        label={state.question.prompt}
        value={answer}
        onChange={setAnswer}
        layout="list"
        disabled={expired}
        options={state.question.options.map((option) => ({ value: option, label: option }))}
      />
      {expired && <p role="status">{t("activity.answerTimeExpired")}</p>}
    </CommandForm>
  );
}
