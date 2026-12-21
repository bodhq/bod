import type { EntityDifference } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  DetailList,
  Dialog,
  DisclosureSummary,
  downloadCsv,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useRecordCatalog,
  useTranslation,
  ValueText,
} from "@bod/core";

import { weekdays } from "../../../grid/names";
import { periodTime } from "../../../grid/periods";
import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { useRuleSummary } from "../../preferences/components/RuleSummary";
import { preferenceCodes } from "../../preferences/options";
import { useSnapshotComparison } from "../hooks/useSnapshotComparison";
import { useVersionOverview } from "../hooks/useVersionOverview";
import { SnapshotSelection } from "./SnapshotSelection";

export function VersionComparison({
  versionId,
  onClose,
  embedded = false,
}: {
  versionId: string;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { t, i18n } = useTranslation("timetable"),
    m = useSnapshotComparison(versionId),
    { resources } = useRecordCatalog();
  const aLabels = useVersionOverview(versionId),
    bLabels = useVersionOverview(m.selected);
  const summarize = useRuleSummary();
  const number = (value: unknown) =>
    typeof value === "number"
      ? new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(value)
      : typeof value === "boolean"
        ? t(value ? "compare.yes" : "compare.no")
        : value == null
          ? "—"
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
  const resource = (name: string) => resources.find((row) => row.id === name);
  const codeFor = (entity: string, row: EntityDifference["before"]) =>
    entity === "timetable_preferences"
      ? preferenceCodes.find((code) => code === row?.code)
      : undefined;
  const title = (row: EntityDifference) => {
    const code = codeFor(row.entity_type, row.after ?? row.before);
    return code ? t(`priority.${code}`) : (resource(row.entity_type)?.title ?? row.entity_type);
  };
  const fields = (row: EntityDifference) => {
    const keys = row.fields.length ? row.fields : Object.keys(row.before ?? row.after ?? {});
    return keys.length > 1 &&
      row.kind !== "changed" &&
      codeFor(row.entity_type, row.after ?? row.before)
      ? keys.filter((field) => field !== "code")
      : keys;
  };
  const value = (row: EntityDifference, field: string, side: "before" | "after") => {
    const record = row[side];
    const item = record?.[field];
    const code = codeFor(row.entity_type, record);
    const overview = side === "before" ? aLabels : bLabels;
    const name = (id: string) =>
      Object.values(overview.names).find((names) => names[id])?.[id] ?? id;
    const assignmentLabel = (id: string) => {
      const match = overview.assignments.find((assignment) => assignment.id === id);
      return match
        ? [match.subject_name, match.group_name, match.teacher_name].filter(Boolean).join(", ")
        : name(id);
    };
    if (code && field === "code") return t(`priority.${code}`);
    if (
      code &&
      field === "parameters" &&
      item &&
      typeof item === "object" &&
      !Array.isArray(item)
    ) {
      const parameters = item as Record<string, unknown>;
      const context = [
        parameters.teacher_id,
        parameters.group_id,
        parameters.teaching_assignment_id,
      ]
        .filter((id): id is string => typeof id === "string")
        .map(assignmentLabel);
      return [...context, summarize({ code, parameters, roomName: name })].join(", ");
    }
    if (field === "day_of_week" && typeof item === "number")
      return weekdays()[item - 1] ?? number(item);
    if (typeof item !== "string") return number(item);
    if (field === "teaching_assignment_id") return assignmentLabel(item);
    if (field === "cycle_week_id")
      return overview.weeks.find((week) => week.id === item)?.code ?? item;
    if (field === "time_slot_id") {
      const slot = overview.slots.find((slot) => slot.id === item);
      if (slot) return t("daily.slotTime", periodTime(slot));
    }
    return field.endsWith("_id") ? name(item) : item;
  };
  const label = (entity: string, field: string) =>
    resource(entity)?.fields.find((f) => f.name === field)?.label ?? field;
  const result = m.comparison.data;
  const content = (
    <div className="ui-stack">
      <SnapshotSelection model={m} versionId={versionId} />
      {m.before &&
        m.after &&
        m.before !== m.after &&
        (m.comparison.isPending ? (
          <LoadingState>{t("compare.loading")}</LoadingState>
        ) : m.comparison.isError ? (
          <ErrorState error={m.comparison.error} onRetry={m.comparison.refetch} />
        ) : (
          result && (
            <>
              {(!result.scoring_comparable || !result.lineage_complete) && (
                <p>{t("snapshots.limited")}</p>
              )}
              <PanelHeader
                title={t("commands.people", {
                  teachers: result.affected_teacher_count,
                  students: result.affected_student_count,
                })}
                actions={
                  <Button
                    variant="secondary"
                    disabled={!result.differences.length}
                    onClick={() =>
                      downloadCsv(
                        "bod-timetable-comparison.csv",
                        [
                          t("compare.record"),
                          t("compare.type"),
                          t("snapshots.fields"),
                          t("compare.before"),
                          t("compare.after"),
                        ],
                        result.differences.flatMap((row) =>
                          fields(row).map((field) => [
                            title(row),
                            t(`compare.${row.kind}`),
                            label(row.entity_type, field),
                            value(row, field, "before"),
                            value(row, field, "after"),
                          ]),
                        ),
                      )
                    }
                  >
                    {t("commands.exportPage")}
                  </Button>
                }
              />
              {!result.total ? (
                <EmptyState title={t("compare.noChanges")} />
              ) : (
                <div className="ui-stack">
                  <p>
                    {t("compare.pageRange", {
                      first: m.offset + 1,
                      last: m.offset + result.differences.length,
                      total: result.total,
                    })}
                  </p>
                  {m.groups.map(({ key, assignmentId, changes }) => {
                    const assignment =
                      assignmentId &&
                      (bLabels.assignments.find((row) => row.id === assignmentId) ??
                        aLabels.assignments.find((row) => row.id === assignmentId));
                    const groupName = assignment
                      ? [assignment.subject_name, assignment.group_name, assignment.teacher_name]
                          .filter(Boolean)
                          .join(", ")
                      : (resource(changes[0]?.entity_type ?? "")?.title ?? t("compare.record"));
                    return (
                      <details key={key}>
                        <DisclosureSummary>
                          {t("compare.group", { name: groupName, count: changes.length })}
                        </DisclosureSummary>
                        <ul className="ui-plain-list">
                          {changes.map((row, index) => (
                            <RecordRow
                              key={`${row.entity_type}:${row.root_id ?? row.before_id ?? row.after_id ?? index}:${JSON.stringify(row.fields)}`}
                              title={title(row)}
                              metadata={
                                <Badge
                                  kind="status"
                                  tone={
                                    row.kind === "added"
                                      ? "success"
                                      : row.kind === "removed"
                                        ? "warning"
                                        : "info"
                                  }
                                >
                                  {t(`compare.${row.kind}`)}
                                </Badge>
                              }
                            >
                              <DetailList
                                items={fields(row).map((field) => ({
                                  key: field,
                                  label: label(row.entity_type, field),
                                  value:
                                    row.kind === "added"
                                      ? value(row, field, "after")
                                      : row.kind === "removed"
                                        ? value(row, field, "before")
                                        : t("snapshots.value", {
                                            before: value(row, field, "before"),
                                            after: value(row, field, "after"),
                                          }),
                                }))}
                              />
                            </RecordRow>
                          ))}
                        </ul>
                      </details>
                    );
                  })}
                </div>
              )}
              <Pagination
                label={t("compare.title")}
                offset={m.offset}
                pageSize={20}
                count={result.differences.length}
                total={result.total}
                onChange={m.setOffset}
                pending={m.comparison.isFetching}
              />
              {!!result.total_metric_differences && (
                <details>
                  <DisclosureSummary>{t("snapshots.metrics")}</DisclosureSummary>
                  <ul className="ui-plain-list">
                    {result.metric_differences.map((row) => (
                      <RecordRow
                        key={`${row.code}:${JSON.stringify(row.parameters)}`}
                        title={
                          row.code in analysisCs
                            ? t(`analysis.${row.code}` as "analysis.otherMetric")
                            : t("analysis.otherMetric")
                        }
                        metadata={
                          <ValueText>
                            {t("snapshots.value", {
                              before: number(row.before_value),
                              after: number(row.after_value),
                            })}
                          </ValueText>
                        }
                      />
                    ))}
                  </ul>
                  <Pagination
                    label={t("snapshots.metrics")}
                    offset={m.metricOffset}
                    pageSize={20}
                    count={result.metric_differences.length}
                    total={result.total_metric_differences}
                    onChange={m.setMetricOffset}
                    pending={m.comparison.isFetching}
                  />
                </details>
              )}
            </>
          )
        ))}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader title={t("compare.title")} description={t("snapshots.hint")} />
      {content}
    </Panel>
  ) : (
    <Dialog
      open
      title={t("compare.title")}
      description={t("snapshots.hint")}
      onClose={onClose}
      busy={m.capture.isPending}
      showCancel
      size="wide"
    >
      {content}
    </Dialog>
  );
}
