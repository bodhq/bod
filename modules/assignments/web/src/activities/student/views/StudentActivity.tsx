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
  PanelHeader,
  ProgressMeter,
  RecordAttachments,
  RecordRow,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { AttemptEditor } from "../components/AttemptEditor";

export function StudentActivity({
  activity,
  onClose,
}: {
  activity: StudentActivityRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const respond = usePermissions()("activities.respond");
  return respond ? (
    <ActivityAttempts activity={activity} onClose={onClose} />
  ) : (
    <Panel>
      <PanelHeader
        variant="page"
        title={activity.title}
        actions={
          <NavigationButton size="default" onClick={onClose}>
            {t("back")}
          </NavigationButton>
        }
      />
      <EmptyState title={t("activity.respondRequired")} />
    </Panel>
  );
}

function ActivityAttempts({
  activity,
  onClose,
}: {
  activity: StudentActivityRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.attempts(activity.id));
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
  if (starting)
    return (
      <CommandForm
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
      <PanelHeader
        variant="page"
        title={activity.title}
        actions={
          <NavigationButton size="default" onClick={onClose}>
            {t("back")}
          </NavigationButton>
        }
      />
      <p>
        {t("due")}
        {": "}
        <DateText value={activity.due_at} includeTime />
      </p>
      <RecordAttachments
        sourceType="activity_versions"
        sourceId={activity.id}
        sourceLabel={activity.title}
      />
      <div className="assignment-facts">
        <span>{t("board.activityQuestions", { count: activity.questions.length })}</span>
        {query.data && (
          <span>
            {t("activity.attemptsUsed", { used: rows.length, count: activity.max_attempts })}
          </span>
        )}
      </div>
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
            <ul className="ui-plain-list">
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
