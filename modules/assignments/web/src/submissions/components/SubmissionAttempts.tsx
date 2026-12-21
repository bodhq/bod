import {
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordAttachments,
  TextContent,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { attemptQueries } from "../api";

export function SubmissionAttempts({
  assignmentId,
  assignmentTitle,
  submissionId,
  legacyText,
  studentId,
  groupId,
  subjectId,
  editable,
  locked,
  onEditingChange,
}: {
  assignmentId: string;
  assignmentTitle: string;
  submissionId: string;
  legacyText: string;
  studentId: string;
  groupId: string;
  subjectId: string;
  editable: boolean;
  locked: boolean;
  onEditingChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();

  const query = useQuery(attemptQueries.list(submissionId));
  const [selected, setSelected] = useQueryValue("attempt");
  const rows = [...(query.data ?? [])].sort((a, b) => b.number - a.number);
  const attempt = selected ? rows.find((row) => row.id === selected) : rows[0];
  const Grading = useExtension("assignments.attempt-grading");
  const gradingAllowed =
    query.data !== undefined &&
    !!attempt &&
    editable &&
    !!Grading &&
    (can("grading.write") || can("grading.manage"));
  const links = useQuery(attemptQueries.grades(attempt?.id ?? "", gradingAllowed));
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader title={t("board.studentWork")} />
        {query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : selected && !attempt ? (
          <EmptyState
            title={t("attempts.unavailable")}
            action={
              rows.length ? (
                <NavigationButton size="default" onClick={() => setSelected("")}>
                  {t("attempts.latest")}
                </NavigationButton>
              ) : undefined
            }
          />
        ) : !attempt ? (
          <>
            <EmptyState title={t("attempts.empty")} />
            <TextContent>{legacyText}</TextContent>
          </>
        ) : (
          <>
            {rows.length > 1 && (
              <ChoiceGroup
                variant="filter"
                stretch={false}
                disabled={locked}
                label={t("attempts.select")}
                value={attempt.id}
                onChange={setSelected}
                options={rows.map((row) => ({
                  value: row.id,
                  label: t("attempt", { number: row.number }),
                }))}
              />
            )}
            <div className="assignment-facts">
              {rows.length === 1 && <span>{t("attempt", { number: attempt.number })}</span>}
              <strong>
                <DateText value={attempt.submitted_at} includeTime />
              </strong>
              <span>{t(attempt.late ? "late" : "onTime")}</span>
              <span>
                {t("workflow.versionNumber", { number: attempt.assignment_version_number })}
              </span>
            </div>
            {attempt.id !== rows[0]?.id && <p role="status">{t("board.earlier")}</p>}
            {attempt.text && <TextContent>{attempt.text}</TextContent>}
            {attempt.attachment_ids.length > 0 && (
              <RecordAttachments
                sourceType="assignment_attempts"
                sourceId={attempt.id}
                expected
                sourceLabel={t("attempt", { number: attempt.number })}
              />
            )}
          </>
        )}
      </Panel>
      {gradingAllowed && (
        <>
          {links.error && (
            <Panel>
              <ErrorState error={links.error} onRetry={() => links.refetch()} />
            </Panel>
          )}
          {links.data?.available && attempt && Grading ? (
            <Grading
              key={attempt.id}
              assignmentId={assignmentId}
              submissionId={submissionId}
              assignmentTitle={assignmentTitle}
              attemptId={attempt.id}
              studentId={studentId}
              groupId={groupId}
              subjectId={subjectId}
              gradeIds={links.data.grade_ids}
              onEditingChange={onEditingChange}
            />
          ) : links.isPending ? (
            <Panel>
              <LoadingState />
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
