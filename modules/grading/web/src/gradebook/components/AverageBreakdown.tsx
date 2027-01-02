import type { GradeRead } from "@bod/api-client";

import { DateText, DetailList, ErrorState, LoadingState, useTranslation } from "@bod/core";

import { useGradeAverage } from "../../assessments/components/GradeAverage";
import { GradePeriodText } from "../../assessments/components/GradePeriodText";
import { formatShare, formatWeight } from "../../assessments/components/GradeWeight";

export function AverageBreakdown({ grade, records }: { grade: GradeRead; records: GradeRead[] }) {
  const { t, i18n } = useTranslation("grading");
  const query = useGradeAverage(grade);
  if (query.isPending) return <LoadingState layout="detail" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  const sources = new Map(
    records
      .filter(
        (g) =>
          g.student_id === grade.student_id &&
          g.subject_id === grade.subject_id &&
          g.period_from === grade.period_from &&
          g.period_to === grade.period_to,
      )
      .map((g) => [g.id, g]),
  );
  const rows = [...data.contributions].sort((a, b) =>
    (sources.get(b.grade_id)?.graded_on ?? "").localeCompare(
      sources.get(a.grade_id)?.graded_on ?? "",
    ),
  );
  const total = rows.reduce((sum, row) => sum + Number(row.weight), 0);
  const decimal = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const excluded = Object.entries(data.exclusions ?? {});
  function source(id: string, fallback: string) {
    const record = sources.get(id);
    return record ? (
      <span className="grading-identity">
        {record.assessment_title || record.comment || fallback}
        <small>
          <DateText value={record.graded_on} />
        </small>
      </span>
    ) : (
      fallback
    );
  }
  return (
    <div className="grading-breakdown">
      <span>
        <GradePeriodText grade={grade} />
      </span>
      <strong className="grading-detail-value">
        {data.average == null ? t("noCountedGrades") : decimal.format(Number(data.average))}
      </strong>
      <span>{t("averageBasis", { count: rows.length, weight: formatWeight(total) })}</span>
      <DetailList
        items={rows.map((row) => ({
          key: row.grade_id,
          label: source(row.grade_id, row.value),
          value: (
            <span className="grading-identity">
              {t("weightedTerm", {
                value: formatWeight(row.numeric_value),
                weight: formatWeight(row.weight),
              })}
              <small>{formatShare(Number(row.weight), total, i18n.language)}</small>
            </span>
          ),
        }))}
      />
      {excluded.length > 0 && (
        <>
          <strong>{t("outsideAverage")}</strong>
          <DetailList
            items={excluded.map(([id, reason]) => ({
              key: id,
              label: source(id, t("singleMark")),
              value: t(reason === "replaced" ? "replacedMark" : "withoutNumber"),
            }))}
          />
        </>
      )}
      <small>{t("averageFormula")}</small>
      {data.scope === "authorized_teaching" && <small>{t("averageScopeTeaching")}</small>}
    </div>
  );
}
