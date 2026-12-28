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
  LoadMore,
  Panel,
  PanelHeader,
  RecordRow,
  Stack,
  useRecordCatalog,
  useTranslation,
  ValueText,
} from "@bod/core";

import { weekdays } from "../../../grid/names";
import { periodTime } from "../../../grid/periods";
import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { cs as versionsCs } from "../../../i18n/planning/versions";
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
  const assignmentName = (id?: string) => {
    const row =
      id &&
      (bLabels.assignments.find((row) => row.id === id) ??
        aLabels.assignments.find((row) => row.id === id));
    return row
      ? [row.subject_name, row.group_name, row.teacher_name].filter(Boolean).join(", ")
      : "";
  };
  const entryTime = (row: EntityDifference, side: "before" | "after") => {
    if (row.entity_type !== "timetable_entries" || !row[side]) return "";
    const overview = side === "before" ? aLabels : bLabels;
    const entry = row[side];
    const week = overview.weeks.find((week) => week.id === entry.cycle_week_id);
    const day = weekdays()[Number(entry.day_of_week) - 1];
    const slot = overview.slots.find((slot) => slot.id === entry.time_slot_id);
    return [
      week && t("loads.week", { code: week.code }),
      day,
      slot && t("daily.slotTime", periodTime(slot)),
    ]
      .filter(Boolean)
      .join(", ");
  };
  const result = m.comparison.data;
  const reasons = (result?.comparability_reasons ?? []).map((reason) => {
    const key = `snapshots.reason.${reason}`;
    return Object.hasOwn(versionsCs, key)
      ? t(key as Extract<keyof typeof versionsCs, `snapshots.reason.${string}`>)
      : t("snapshots.limited");
  });
  const content = (
    <Stack>
      <SnapshotSelection model={m} versionId={versionId} />
      {m.before &&
        m.after &&
        m.before !== m.after &&
        (m.comparison.isPending ? (
          <LoadingState layout="list">{t("compare.loading")}</LoadingState>
        ) : m.comparison.isError ? (
          <ErrorState error={m.comparison.error} onRetry={m.comparison.refetch} />
        ) : (
          result && (
            <>
              {(!result.scoring_comparable || !result.lineage_complete) && (
                <div role="status">
                  {reasons.length ? (
                    [...new Set(reasons)].map((reason) => <p key={reason}>{reason}</p>)
                  ) : (
                    <p>{t("snapshots.limited")}</p>
                  )}
                </div>
              )}
              <PanelHeader
                title={t("snapshots.people")}
                actions={
                  <Button
                    variant="secondary"
                    disabled={!result.differences.length}
                    onClick={() =>
                      downloadCsv(
                        "bod-timetable-comparison.csv",
                        [
                          t("compare.record"),
                          t("snapshots.assigned"),
                          t("snapshots.beforeTime"),
                          t("snapshots.afterTime"),
                          t("compare.type"),
                          t("snapshots.fields"),
                          t("compare.before"),
                          t("compare.after"),
                        ],
                        result.differences.flatMap((row) =>
                          fields(row).map((field) => [
                            title(row),
                            assignmentName(
                              String(
                                row.after?.teaching_assignment_id ??
                                  row.before?.teaching_assignment_id ??
                                  "",
                              ),
                            ),
                            entryTime(row, "before"),
                            entryTime(row, "after"),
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
              <DetailList
                layout="metrics"
                items={[
                  { key: "changes", label: t("review.changes"), value: result.total },
                  {
                    key: "teachers",
                    label: t("analysis.teachers"),
                    value: result.affected_teacher_count,
                  },
                  {
                    key: "students",
                    label: t("analysis.students"),
                    value: result.affected_student_count,
                  },
                ]}
              />
              {!result.total ? (
                <EmptyState title={t("compare.noChanges")} />
              ) : (
                <Stack>
                  {result.differences.length < result.total && (
                    <p>
                      {t("compare.pageRange", {
                        first: 1,
                        last: result.differences.length,
                        total: result.total,
                      })}
                    </p>
                  )}
                  {result.differences.some((row) => row.entity_type === "timetable_entries") && (
                    <ValueText>{t("snapshots.reference")}</ValueText>
                  )}
                  {m.groups.map(({ key, assignmentId, changes }) => {
                    const groupName =
                      assignmentName(assignmentId) ||
                      resource(changes[0]?.entity_type ?? "")?.title ||
                      t("compare.record");
                    return (
                      <details key={key}>
                        <DisclosureSummary>
                          {t("compare.group", { name: groupName, count: changes.length })}
                        </DisclosureSummary>
                        <ul className="ui-plain-list">
                          {changes.map((row, index) => (
                            <RecordRow
                              key={`${row.entity_type}:${row.root_id ?? row.before_id ?? row.after_id ?? index}:${JSON.stringify(row.fields)}`}
                              title={entryTime(row, row.before ? "before" : "after") || title(row)}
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
                </Stack>
              )}
              {result.differences.length < result.total && (
                <LoadMore {...m.comparison.continuation} />
              )}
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
                  {result.metric_differences.length < result.total_metric_differences && (
                    <LoadMore {...m.comparison.continuation} />
                  )}
                </details>
              )}
            </>
          )
        ))}
    </Stack>
  );
  return embedded ? (
    <Panel stack>
      <PanelHeader variant="page" title={t("compare.title")} description={t("snapshots.hint")} />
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
