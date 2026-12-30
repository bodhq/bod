import { Dialog, EmptyState, ErrorState, LoadingState, useTranslation } from "@bod/core";

import { GradeDetail } from "../../gradebook/components/GradeDetail";
import { useGradebook } from "../../gradebook/hooks/useGradebook";
import { useGradeIdentity } from "../../gradebook/hooks/useGradeIdentity";

export function AssignmentGradeDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const { query } = useGradebook();
  const identity = useGradeIdentity();
  const grades = query.data ?? [];
  const current = grades.find((row) => row.id === id);
  if (current)
    return (
      <GradeDetail
        withinAssessment
        grade={current}
        records={grades}
        identity={identity(current)}
        onClose={onClose}
      />
    );
  return (
    <Dialog open showCancel title={t("pageTitle")} onClose={onClose}>
      {query.isPending ? (
        <LoadingState layout="detail" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <EmptyState title={t("gradeUnavailable")} />
      )}
    </Dialog>
  );
}
