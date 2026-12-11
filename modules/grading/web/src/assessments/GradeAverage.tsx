import type { GradeAverage as AverageRead, GradeRead } from "@bod/api-client";

import {
  DataTable,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  request,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export function GradeAverage({ grade }: { grade: GradeRead }) {
  const { t } = useTranslation("grading");
  const query = useQuery({
    queryKey: [
      "grading",
      "average",
      grade.student_id,
      grade.subject_id,
      grade.period_from,
      grade.period_to,
    ],
    queryFn: ({ signal }) =>
      request<AverageRead>("GET", "/api/v1/grading/grades/average", {
        signal,
        query: {
          student_id: grade.student_id,
          subject_id: grade.subject_id,
          period_from: grade.period_from,
          period_to: grade.period_to,
        },
      }),
  });
  return (
    <DetailSection title={t("weightedAverage")}>
      {query.isPending ? (
        <LoadingState layout="inline" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <div className="ui-stack">
          <strong>
            {query.data.average == null
              ? t("averageNotAvailable")
              : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
                  Number(query.data.average),
                )}
          </strong>
          {query.data.scope === "authorized_teaching" && <p>{t("averageScopeTeaching")}</p>}
          {query.data.contributions.length ? (
            <DataTable
              label={t("averageContributions")}
              rows={query.data.contributions}
              getKey={(row) => row.grade_id}
              columns={[
                { key: "value", label: t("value"), render: (row) => row.value },
                { key: "weight", label: t("weight"), render: (row) => String(row.weight) },
              ]}
            />
          ) : (
            <EmptyState title={t("noGrade")} />
          )}
        </div>
      )}
    </DetailSection>
  );
}
