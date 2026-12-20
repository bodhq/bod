import type { YearRolloverModel } from "../hooks/useYearRollover";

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
  ValueGroup,
  ValueText,
} from "@bod/core";

import { RolloverGroups } from "./RolloverGroups";
import { RolloverPreferences } from "./RolloverPreferences";
import { RolloverWorkloads } from "./RolloverWorkloads";

export function RolloverReview({ model: m }: { model: YearRolloverModel }) {
  const { t, preview } = m;
  const can = usePermissions();
  if (!preview) return null;
  const state = m.review.data;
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
      {!!preview.group_targets?.length && m.source && <RolloverGroups model={m} />}
      <RolloverWorkloads model={m} />
      <RolloverPreferences model={m} />
      <DetailSection title={t("rollover.classReview")}>
        <DataTable
          label={t("rollover.classReview")}
          getKey={(row) => row.target_name}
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
      {(
        [
          {
            rows: m.graduating,
            titleKey: "rollover.graduatingReview",
            hint: "rollover.graduateHint",
          },
          { rows: m.skipped, titleKey: "rollover.excluded", hint: "rollover.excludedHint" },
        ] as const
      ).map(
        ({ rows, titleKey, hint }) =>
          rows.length > 0 && (
            <DetailSection key={titleKey} title={t(titleKey)}>
              <p>{t(hint)}</p>
              <ul>
                {rows.map((row) => (
                  <li key={row.source_class_id}>{classes.get(row.source_class_id)}</li>
                ))}
              </ul>
            </DetailSection>
          ),
      )}
      {m.blockingIssues.length > 0 && (
        <DetailSection title={t("rollover.blocked")}>
          <p>{t("rollover.blockedHint")}</p>
          <DetailList
            items={m.blockingIssues.map(({ code, teacher_id, assignment_ids, context }, index) => {
              const group = context?.group_name;
              return {
                key: [code, teacher_id, index].join("-"),
                label: teacher_id
                  ? (m.names.get(teacher_id) ?? t("rollover.unavailableTeacher"))
                  : typeof group === "string"
                    ? group
                    : t("rollover.blocked"),
                value:
                  code === "teacher_ineligible"
                    ? t("rollover.blockedAssignments", { count: assignment_ids?.length ?? 0 })
                    : t(
                        code === "rollover_group_targets_required"
                          ? "rollover.groupDestination"
                          : "rollover.reviewSources",
                      ),
              };
            })}
          />
        </DetailSection>
      )}
      <DetailSection title={t("rollover.studentReview")}>
        {m.review.isPending ? (
          <LoadingState>{t("rollover.loading")}</LoadingState>
        ) : m.review.error ? (
          <ErrorState error={m.review.error} onRetry={() => m.review.refetch()} />
        ) : m.reviewStale ? (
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
                  render: (row) => (
                    <ValueGroup>
                      <span>{m.names.get(row.student_id) ?? t("rollover.unavailableStudent")}</span>
                      {m.usernames.get(row.student_id) && (
                        <ValueText>{m.usernames.get(row.student_id)}</ValueText>
                      )}
                    </ValueGroup>
                  ),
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
      {state && !state.can_confirm && !m.reviewStale && !m.blockingIssues.length && (
        <p role="status">{t("rollover.blocked")}</p>
      )}
      <Checkbox
        label={t("rollover.acknowledge")}
        checked={m.acknowledged}
        onChange={(e) => m.setAcknowledged(e.target.checked)}
        disabled={!m.canConfirm}
      />
    </div>
  );
}
