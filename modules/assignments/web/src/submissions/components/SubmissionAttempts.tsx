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
  Stack,
  TextContent,
  useAuthStore,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { attemptQueries } from "../api";
import { PublishedAttemptGrades } from "./PublishedAttemptGrades";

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

  const user = useAuthUser();
  const context = user?.active_context ?? user?.active_role;
  const session = useAuthStore((state) => state.sessionVersion);
  const family = context === "student" || context === "parent";
  const query = useQuery(attemptQueries.list(submissionId, session));
  const [selected, setSelected] = useQueryValue("attempt");
  const rows = (query.data ?? [])
    .filter((row) => row.assignment_id === assignmentId && row.submission_id === submissionId)
    .sort((a, b) => b.number - a.number);
  const attempt = query.isSuccess
    ? selected
      ? rows.find((row) => row.id === selected)
      : rows[0]
    : undefined;
  const Grading = useExtension("assignments.attempt-grading");
  const GradeDetail = useExtension("assignments.grade-detail");
  const editor = !family && editable && Grading && (can("grading.write") || can("grading.manage"));
  const reader =
    family &&
    GradeDetail &&
    can("grading.read") &&
    (can("assignments.read") || can("assignments.submit"));
  const access = editor ? "editor" : reader ? "reader" : null;
  const links = useQuery(attemptQueries.grades(attempt?.id ?? "", access, session));
  return (
    <Stack>
      <Panel stack>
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
            <div className="assignment-reading">
              <TextContent>{legacyText}</TextContent>
            </div>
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
            {attempt.text && (
              <div className="assignment-reading">
                <TextContent>{attempt.text}</TextContent>
              </div>
            )}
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
      {attempt && access && (
        <>
          {links.error && (
            <Panel>
              <ErrorState error={links.error} onRetry={() => links.refetch()} />
            </Panel>
          )}
          {links.isSuccess &&
            links.data &&
            access === "reader" &&
            GradeDetail &&
            !links.isFetching && (
              <PublishedAttemptGrades number={attempt.number} ids={links.data.grade_ids} />
            )}
          {links.isSuccess && links.data && access === "editor" && Grading ? (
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
    </Stack>
  );
}
