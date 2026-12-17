import type { GradeRead } from "@bod/api-client";

import {
  Button,
  ButtonLink,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";

import { attemptGradeQueries, useAttemptLinkActions } from "../api";
import { assignmentSource, assignmentSourceUrl } from "../navigation";

export function AssignmentSourceContext({ grade }: { grade?: GradeRead }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const [assignment] = useQueryValue("sourceAssignment");
  const [submission] = useQueryValue("sourceSubmission");
  const [attempt] = useQueryValue("sourceAttempt");
  const source = assignmentSource(assignment, submission, attempt);
  const assignments = useExtension("records.link.school_assignments");
  const user = useAuthUser();
  const [group] = useQueryValue("group");
  const [subject] = useQueryValue("subject");
  const [student] = useQueryValue("student");
  if (!assignments || !source || (!can("assignments.write") && !can("assignments.manage")))
    return null;
  return (
    <Panel>
      <PanelHeader
        title={t("attemptLinks.sourceTitle")}
        description={grade ? undefined : t("attemptLinks.sourceHint")}
        actions={
          <ButtonLink variant="secondary" href={assignmentSourceUrl(source)}>
            {t("attemptLinks.backToAttempt")}
          </ButtonLink>
        }
      />
      {grade?.status === "draft" &&
        grade.student_id === student &&
        grade.subject_id === subject &&
        grade.group_id === group &&
        (can("grading.manage") || (can("grading.write") && grade.created_by === user?.id)) && (
          <DraftLink key={grade.id} grade={grade} attempt={source.attemptId} />
        )}
    </Panel>
  );
}

function DraftLink({ grade, attempt }: { grade: GradeRead; attempt: string }) {
  const { t } = useTranslation("grading");
  const link = useQuery(attemptGradeQueries.link(grade.id));
  const send = useAttemptLinkActions();
  const action = useMutation({
    mutationFn: () => send(grade, attempt),
    onSuccess: () => link.refetch(),
  });
  if (link.isPending) return <LoadingState layout="inline" />;
  if (link.isError) return <ErrorState error={link.error} onRetry={link.refetch} />;
  if (link.data)
    return (
      <p role="status">
        {t(
          link.data.attempt_id === attempt
            ? "attemptLinks.alreadyHere"
            : "attemptLinks.alreadyElsewhere",
        )}
      </p>
    );
  return (
    <>
      <div className="page-actions">
        <Button
          disabled={link.isFetching}
          isLoading={action.isPending}
          onClick={() => action.mutate()}
        >
          {t("attemptLinks.add")}
        </Button>
      </div>
      {action.isError && <ErrorState error={action.error} />}
    </>
  );
}
