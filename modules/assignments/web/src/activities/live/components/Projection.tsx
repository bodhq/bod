import { DateText, ErrorState, LoadingState, Panel, PanelHeader, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { activityQueries } from "../../api";

export function Projection({ id }: { id: string }) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.projection(id, true));
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error)
    return (
      <Panel>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  const state = query.data;
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("activity.projection")} />
      <p>
        {t("activity.participation", {
          answers: state.response_count,
          participants: state.participant_count,
        })}
      </p>
      {state.question && <p>{state.question.prompt}</p>}
      {state.revealed_correct_option !== null && (
        <p>{t("activity.correctAnswer", { answer: state.revealed_correct_option })}</p>
      )}
      {state.question_closes_at && state.status === "open" && (
        <DateText value={state.question_closes_at} includeTime />
      )}
      {state.response_distribution && (
        <dl className="ui-stack">
          {Object.entries(state.response_distribution).map(([answer, count]) => (
            <div key={answer}>
              <dt>{answer}</dt>
              <dd>{count}</dd>
            </div>
          ))}
        </dl>
      )}
      {state.leaderboard !== null && (
        <>
          <p>{t("activity.leaderboard")}</p>
          <ol>
            {state.leaderboard.map((row) => (
              <li key={row.student_id}>
                {row.name}
                {": "}
                {t("activity.gamePoints", { count: row.points })}
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  );
}
