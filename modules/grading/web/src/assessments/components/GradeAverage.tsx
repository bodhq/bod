import type { GradeRead } from "@bod/api-client";

import { gradeAverageApiV1GradingGradesAverageGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  DataTable,
  DateText,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Stack,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { formatShare, formatWeight, useGradeLabel } from "./GradeWeight";

export function useGradeAverage(grade: GradeRead, enabled = true) {
  const user = useAuthUser();
  return useQuery({
    enabled,
    staleTime: 15000,
    queryKey: [
      "grading",
      "average",
      user?.id,
      user?.active_context,
      user?.active_role,
      grade.student_id,
      grade.subject_id,
      grade.period_from,
      grade.period_to,
    ],
    queryFn: async ({ signal }) =>
      apiData(
        await gradeAverageApiV1GradingGradesAverageGet({
          client: apiClient,
          signal,
          query: {
            student_id: grade.student_id,
            subject_id: grade.subject_id,
            period_from: grade.period_from,
            period_to: grade.period_to,
          },
        }),
      ),
  });
}

export function GradeAverage({ grade, records }: { grade: GradeRead; records: GradeRead[] }) {
  const { t, i18n } = useTranslation("grading");
  const label = useGradeLabel();
  const query = useGradeAverage(grade);
  const rows = query.data?.contributions ?? [];
  const total = rows.reduce((sum, row) => sum + Number(row.weight), 0);
  const included = rows.some((row) => row.grade_id === grade.id);
  const numeric = grade.scale_values?.[grade.value] != null;
  const share = (weight: number, sum: number) => formatShare(weight, sum, i18n.language);
  const sources = new Map(
    records
      .filter(
        (item) => item.student_id === grade.student_id && item.subject_id === grade.subject_id,
      )
      .map((item) => [item.id, item]),
  );
  return (
    <details className="grading-computation">
      <DisclosureSummary>
        <span className="grading-average-summary">
          {t("weightedAverage")}
          {query.isError ? (
            <span>{t("averageNotAvailable")}</span>
          ) : query.isPending ? (
            <LoadingState layout="inline" />
          ) : query.data.average == null ? (
            <span>—</span>
          ) : (
            <span>
              {new Intl.NumberFormat(i18n.language, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }).format(Number(query.data.average))}
            </span>
          )}
        </span>
      </DisclosureSummary>
      {query.isPending ? null : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <Stack>
          {query.data.average == null && <p>{t("noCountedGrades")}</p>}
          {grade.status === "draft" && numeric && !included && (
            <p>
              {t("gradeSharePreview", {
                share: share(Number(grade.weight), total + Number(grade.weight)),
              })}
            </p>
          )}
          {grade.status === "published" && numeric && !included && (
            <p>
              {t(
                query.data.exclusions?.[grade.id] === "replaced"
                  ? "replacedMark"
                  : "gradeNotCounted",
              )}
            </p>
          )}
          {rows.length > 0 && (
            <p>{t("averageBasis", { count: rows.length, weight: formatWeight(total) })}</p>
          )}
          <p>{t("averageFormula")}</p>
          {query.data.scope === "authorized_teaching" && <p>{t("averageScopeTeaching")}</p>}
          {rows.length > 0 && (
            <>
              <p>{t("averageRule")}</p>
              <DataTable
                compact
                label={t("averageContributions")}
                rows={rows}
                getKey={(row) => row.grade_id}
                columns={[
                  {
                    key: "value",
                    label: t("value"),
                    render: (row) => {
                      const source = sources.get(row.grade_id);
                      const mark = label(row.value, row.numeric_value);
                      return (
                        <span className="grading-identity">
                          {grade.id === row.grade_id ? (
                            <strong aria-current="true">{mark}</strong>
                          ) : (
                            <span>{mark}</span>
                          )}
                          {source && (
                            <small>
                              {source.assessment_title && `${source.assessment_title}, `}
                              <DateText value={source.graded_on} />
                            </small>
                          )}
                        </span>
                      );
                    },
                  },
                  {
                    key: "weight",
                    numeric: true,
                    label: t("weight"),
                    render: (row) => formatWeight(row.weight),
                  },
                  {
                    key: "share",
                    numeric: true,
                    label: t("averageShare"),
                    render: (row) => share(Number(row.weight), total),
                  },
                ]}
              />
            </>
          )}
        </Stack>
      )}
    </details>
  );
}
