import {
  dateLabel,
  ErrorState,
  LoadingState,
  type RecordSourceChoiceProps,
  RecordSourceSelect,
  useTranslation,
} from "@bod/core";

import { formatWeight } from "../../assessments/components/GradeWeight";
import { useGradebook } from "../../gradebook/hooks/useGradebook";
import { GradeSummary, gradeSummary } from "./GradeReferencePreview";

export function GradeReferenceChoice(props: RecordSourceChoiceProps) {
  const { t } = useTranslation("grading");
  const { query } = useGradebook();
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return (
    <RecordSourceSelect
      {...props}
      renderOption={({ grade, context }) => <GradeSummary grade={grade} context={context} />}
      options={(query.data ?? []).map((grade) => ({
        grade: gradeSummary(grade),
        context: [grade.student_name, grade.group_name, t(grade.status)].filter(Boolean).join(", "),
        sourceId: grade.id,
        title: [grade.student_name, grade.assessment_title, grade.value].filter(Boolean).join(", "),
        description: [
          grade.subject_name,
          grade.group_name,
          t("weightValue", { weight: formatWeight(grade.weight) }),
          dateLabel(grade.graded_on),
          t(grade.status),
        ]
          .filter(Boolean)
          .join(", "),
        status: grade.status,
      }))}
    />
  );
}
