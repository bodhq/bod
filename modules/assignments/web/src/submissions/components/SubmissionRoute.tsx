import type { AssignmentProgressStudent, AssignmentRead } from "@bod/api-client";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  Stack,
  useAuthStore,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { submissionQueries } from "../api";
import { SubmissionDetail } from "../views/AssignmentSubmission";

export function SubmissionRoute({
  assignment,
  submissionId,
  review,
  names,
  editable,
  canReturn = false,
  onClose,
}: {
  assignment: AssignmentRead;
  submissionId: string;
  review?: { count: number; next?: () => void; recipient?: AssignmentProgressStudent };
  names: Record<string, string>;
  editable: boolean;
  canReturn?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const session = useAuthStore((state) => state.sessionVersion);
  const query = useQuery(submissionQueries.detail(assignment.id, submissionId, session));
  const status = (query.error as { status?: number } | null)?.status;
  const inaccessible = status === 401 || status === 403 || status === 404;
  if (query.data && !inaccessible) {
    return (
      <Stack>
        {query.error && (
          <Panel>
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          </Panel>
        )}
        <SubmissionDetail
          key={query.data.id}
          submission={query.data}
          assignmentTitle={assignment.title}
          groupId={assignment.group_id}
          subjectId={assignment.subject_id}
          studentName={review?.recipient?.student_name ?? names[query.data.student_id]}
          next={review?.next}
          remaining={review?.count}
          editable={editable && (review?.recipient?.can_give_feedback ?? true)}
          canReturn={canReturn && (review?.recipient?.can_return ?? true)}
          onClose={onClose}
        />
      </Stack>
    );
  }
  return (
    <Panel>
      <PanelHeader
        variant="page"
        title={t("submissions")}
        description={assignment.title}
        actions={
          <NavigationButton size="default" onClick={onClose}>
            {t("back")}
          </NavigationButton>
        }
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <EmptyState title={t("attempts.submissionUnavailable")} />
      )}
    </Panel>
  );
}
