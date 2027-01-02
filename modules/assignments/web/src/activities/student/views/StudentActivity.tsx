import type { AttemptRead, StudentActivityRead } from "@bod/api-client";

import {
  Badge,
  Button,
  CommandForm,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  ProgressMeter,
  RecordAttachments,
  RecordRow,
  useAuthStore,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { AttemptEditor } from "../components/AttemptEditor";

export function StudentActivity({ activity }: { activity: StudentActivityRead }) {
  const { t } = useTranslation("assignments");
  const respond = usePermissions()("activities.respond");
  const session = useAuthStore((state) => state.sessionVersion);
  return respond ? (
    <ActivityAttempts key={`${session}:${activity.id}`} activity={activity} session={session} />
  ) : (
    <Panel>
      <EmptyState title={t("activity.respondRequired")} />
    </Panel>
  );
}

function ActivityAttempts({
  activity,
  session,
}: {
  activity: StudentActivityRead;
  session: number;
}) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.attempts(activity.id, session));
  const actions = useActivityActions();
  const [record, setRecord] = useState<AttemptRead | null>(null);
  const [starting, setStarting] = useState(false);
  if (record)
    return (
      <AttemptEditor
        key={record.id}
        activity={activity}
        attempt={record}
        onSaved={setRecord}
        onClose={() => {
          setRecord(null);
          void query.refetch();
        }}
      />
    );
  const startDialog = starting && (
    <CommandForm
      presentation="dialog"
      feedback={false}
      recoverable
      title={activity.title}
      values={activity.id}
      onClose={() => setStarting(false)}
      submitLabel={t("activity.start")}
      onSubmit={() => actions.start(activity.id)}
      onSaved={(result) => {
        setStarting(false);
        setRecord(result as AttemptRead);
      }}
    >
      <p>{t("activity.startHint")}</p>
      <p>
        {t("due")}
        {": "}
        <DateText value={activity.due_at} includeTime />
      </p>
    </CommandForm>
  );
  const rows = query.data ?? [];
  const unfinished = rows.find((row) => row.status === "in_progress");
  const pastDue = Date.parse(activity.due_at) <= Date.now();
  return (
    <Panel stack>
      {startDialog}
      <div className="assignment-summary">
        <strong>
          {t("due")}
          {": "}
          <DateText value={activity.due_at} includeTime />
        </strong>
        <span>{t("board.activityQuestions", { count: activity.questions.length })}</span>
        {query.data && (
          <span>
            {t("activity.attemptsUsed", { used: rows.length, count: activity.max_attempts })}
          </span>
        )}
      </div>
      <RecordAttachments
        sourceType="activity_versions"
        sourceId={activity.id}
        sourceLabel={activity.title}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {pastDue && <p>{t("activity.expired")}</p>}
          <div className="page-actions">
            {unfinished && !pastDue ? (
              <Button onClick={() => setRecord(unfinished)}>{t("activity.resume")}</Button>
            ) : (
              !pastDue &&
              rows.length < activity.max_attempts && (
                <Button onClick={() => setStarting(true)}>{t("activity.start")}</Button>
              )
            )}
          </div>
          {!rows.length ? null : (
            <ul className="ui-group-list">
              {rows.map((row) => (
                <RecordRow
                  key={row.id}
                  title={t("attempt", { number: row.number })}
                  actions={
                    <NavigationButton size="default" onClick={() => setRecord(row)}>
                      {t("open")}
                    </NavigationButton>
                  }
                >
                  <Badge kind="status" tone={row.status === "submitted" ? "success" : "neutral"}>
                    {t(row.status === "submitted" ? "activity.submitted" : "activity.inProgress")}
                  </Badge>
                  {row.status === "in_progress" && (
                    <ProgressMeter
                      label={t("activity.inProgress")}
                      value={Object.keys(row.answers).length}
                      max={activity.questions.length}
                    />
                  )}
                  {row.points !== null && (
                    <p>
                      {t("activity.points", {
                        points: row.points,
                        total: activity.questions.length,
                      })}
                    </p>
                  )}
                  {row.submitted_at && <DateText value={row.submitted_at} includeTime />}
                </RecordRow>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}
