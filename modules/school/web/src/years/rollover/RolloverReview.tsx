import type { YearRolloverModel } from "./useYearRollover";

import {
  Checkbox,
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  ErrorState,
  LoadingState,
  Pagination,
  rowLabel,
  usePermissions,
} from "@bod/core";

export function RolloverReview({ model: m }: { model: YearRolloverModel }) {
  const { t, preview } = m;
  const can = usePermissions();
  if (!preview) return null;
  const state = m.review.data;
  const stale =
    !!state &&
    (state.id !== preview.id || state.revision !== preview.revision || state.status !== "preview");
  const classes = new Map(m.sourceClasses.map((row) => [String(row.id), rowLabel(row)]));
  return (
    <div className="ui-stack">
      <DetailList
        items={[
          {
            key: "years",
            label: t("rollover.years"),
            value: `${rowLabel(m.source ?? {})} → ${rowLabel(m.target ?? {})}`,
          },
          { key: "classes", label: t("rollover.classes"), value: preview.classes.length },
          { key: "students", label: t("rollover.students"), value: preview.total_students },
          { key: "groups", label: t("rollover.groups"), value: preview.group_count },
          { key: "plans", label: t("rollover.plans"), value: preview.teaching_plan_count },
          {
            key: "expires",
            label: t("rollover.expires"),
            value: <DateText value={preview.expires_at} includeTime />,
          },
        ]}
      />
      <DetailSection title={t("rollover.classReview")}>
        <DataTable
          label={t("rollover.classReview")}
          getKey={(row) => row.source_class_id}
          rows={preview.classes}
          columns={[
            {
              key: "source",
              label: t("rollover.sourceClass"),
              render: (row) => classes.get(row.source_class_id),
            },
            { key: "target", label: t("rollover.targetName"), render: (row) => row.target_name },
            {
              key: "grade",
              label: t("rollover.grade"),
              render: (row) =>
                row.target_grade_level
                  ? t("rollover.gradeValue", { grade: row.target_grade_level })
                  : t("rollover.unspecified"),
            },
            {
              key: "teacher",
              label: t("rollover.teacher"),
              render: (row) =>
                row.class_teacher_id
                  ? (m.names.get(row.class_teacher_id) ?? t("rollover.unavailableTeacher"))
                  : t("rollover.noTeacher"),
            },
          ]}
        />
      </DetailSection>
      {m.sourceClasses.some(
        (row) => !preview.classes.some((transition) => transition.source_class_id === row.id),
      ) && (
        <DetailSection title={t("rollover.excluded")}>
          <p>{t("rollover.excludedHint")}</p>
          <ul>
            {m.sourceClasses
              .filter(
                (row) =>
                  !preview.classes.some((transition) => transition.source_class_id === row.id),
              )
              .map((row) => (
                <li key={String(row.id)}>{rowLabel(row)}</li>
              ))}
          </ul>
        </DetailSection>
      )}
      <DetailSection title={t("rollover.studentReview")}>
        {m.review.isPending ? (
          <LoadingState>{t("rollover.loading")}</LoadingState>
        ) : m.review.error ? (
          <ErrorState error={m.review.error} onRetry={() => m.review.refetch()} />
        ) : stale ? (
          <ErrorState message={t("rollover.expired")} />
        ) : (
          <>
            <DataTable
              label={t("rollover.studentReview")}
              getKey={(row) => row.student_id}
              rows={state?.students ?? []}
              columns={[
                {
                  key: "name",
                  label: t("rollover.student"),
                  render: (row) => m.names.get(row.student_id) ?? t("rollover.unavailableStudent"),
                },
                {
                  key: "source",
                  label: t("rollover.sourceClass"),
                  render: (row) => classes.get(row.source_class_id),
                },
                {
                  key: "target",
                  label: t("rollover.destination"),
                  render: (row) => (row.graduated ? t("rollover.graduate") : row.target_class_name),
                },
              ]}
            />
            <Pagination
              offset={m.offset}
              pageSize={m.pageSize}
              count={state?.students.length ?? 0}
              total={state?.total_students ?? preview.total_students}
              pending={m.review.isFetching}
              onChange={m.setOffset}
            />
          </>
        )}
      </DetailSection>
      {(preview.warnings ?? []).map((warning) => (
        <p key={warning} role="status">
          {t(
            warning === "division_memberships_require_review"
              ? "rollover.membershipWarning"
              : "rollover.unknownWarning",
          )}
        </p>
      ))}
      <p>{t("rollover.finalHint")}</p>
      {can("timetable.edit") && m.copyTeaching && <p>{t("rollover.workloadHint")}</p>}
      <Checkbox
        label={t("rollover.acknowledge")}
        checked={m.acknowledged}
        onChange={(e) => m.setAcknowledged(e.target.checked)}
        disabled={m.review.isFetching || !!m.review.error || stale}
      />
    </div>
  );
}
