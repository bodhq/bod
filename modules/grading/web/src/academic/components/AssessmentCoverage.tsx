import type { AssessmentRead } from "@bod/api-client";

import {
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { academicQueries } from "../api";

export function AssessmentCoverage({ assessment }: { assessment: AssessmentRead }) {
  const { t } = useTranslation("grading");
  const query = useQuery(academicQueries.coverage(assessment));
  const row = query.data?.find((item) => item.assessment_id === assessment.id);
  return (
    <DetailSection title={t("academic.coverage")}>
      <p>{t("academic.coverageHint")}</p>
      {query.isPending ? (
        <LoadingState layout="inline" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : row ? (
        <DetailList
          layout="columns"
          items={[
            { key: "expected", label: t("academic.expected"), value: row.expected_student_count },
            { key: "graded", label: t("academic.graded"), value: row.grade_student_count },
            { key: "nonGrade", label: t("academic.nonGrade"), value: row.non_grade_student_count },
            { key: "missing", label: t("academic.missing"), value: row.missing_student_count },
          ]}
        />
      ) : (
        <EmptyState title={t("academic.noCoverage")} />
      )}
    </DetailSection>
  );
}
