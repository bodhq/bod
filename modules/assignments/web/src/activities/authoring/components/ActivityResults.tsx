import type { ActivityRead, ActivityResult } from "@bod/api-client";

import {
  Button,
  ButtonLink,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  ProgressMeter,
  RecordRow,
  usePermissions,
  useTranslation,
  ValueGroup,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries } from "../../api";

export function ActivityResults({
  activity,
  onGrade,
}: {
  activity: ActivityRead;
  onGrade: (result: ActivityResult, name: string, offset: number) => void;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const [offset, setOffset] = useState(0);
  const query = useQuery(activityQueries.results(activity.id, offset));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("author.results")}
        actions={
          <Button variant="secondary" isLoading={query.isFetching} onClick={() => query.refetch()}>
            {t("host.refresh")}
          </Button>
        }
      />
      <p>{t("author.resultsHint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {!query.data.length ? (
            <EmptyState title={t("author.noResults")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.map((row) => {
                const name = row.student_name || row.student_record_code;
                return (
                  <RecordRow
                    key={row.attempt_id}
                    title={name || t("author.unknownStudent")}
                    actions={
                      row.grade_id ? (
                        <ButtonLink
                          variant="secondary"
                          href={`/app/grading?grade=${encodeURIComponent(row.grade_id)}`}
                        >
                          {t("author.openGrade")}
                        </ButtonLink>
                      ) : (
                        can("grading.write") &&
                        (row.grade_proposal_id || row.can_create_grade_proposal) && (
                          <Button
                            variant="secondary"
                            disabled={!name}
                            onClick={() => name && onGrade(row, name, offset)}
                          >
                            {t(
                              row.grade_proposal_id
                                ? "author.resumeProposal"
                                : "author.proposeGrade",
                            )}
                          </Button>
                        )
                      )
                    }
                  >
                    <div className="assignment-facts">
                      <strong>
                        {t("activity.points", { points: row.points, total: row.max_points })}
                      </strong>
                      {row.max_points > 0 && (
                        <ProgressMeter
                          value={row.points}
                          max={row.max_points}
                          label={t("activity.points", {
                            points: row.points,
                            total: row.max_points,
                          })}
                        />
                      )}
                    </div>
                    <ValueGroup>
                      {t("attempt", { number: row.number })}
                      <DateText value={row.submitted_at} includeTime />
                    </ValueGroup>
                    {!name && <p>{t("author.missingIdentity")}</p>}
                  </RecordRow>
                );
              })}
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
