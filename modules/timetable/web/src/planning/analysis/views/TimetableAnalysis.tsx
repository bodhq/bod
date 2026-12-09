import type { TimetableMetric } from "@bod/api-client/types.gen";
import type { AnalysisEntity } from "../useTimetableAnalysis";

import {
  addDays,
  Badge,
  BadgeGroup,
  Button,
  ChoiceGroup,
  DateBadge,
  DateRangePicker,
  Dialog,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { ChartNoAxesCombined, ClipboardCheck } from "lucide-react";
import { type ComponentProps, useState } from "react";

import { weekdays } from "../../../grid/names";
import { PlanningIssues } from "../components/PlanningIssues";
import { PlanningRules } from "../components/PlanningRules";
import { analysisCs } from "../messages";
import { useTimetableAnalysis } from "../useTimetableAnalysis";

type Model = ReturnType<typeof useTimetableAnalysis>;
type AnalysisLabel = {
  [K in keyof typeof analysisCs]: (typeof analysisCs)[K] extends `${string}{{${string}` ? never : K;
}[keyof typeof analysisCs];

export function TimetableAnalysis({
  versionId,
  context,
  onClose,
  onLocate,
  onPrepare,
  embedded = false,
}: {
  versionId: string;
  context?: ComponentProps<typeof PlanningIssues>["context"];
  onClose: () => void;
  embedded?: boolean;
  onLocate: (id: string, week: string) => void;
  onPrepare?: (step: string) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const m = useTimetableAnalysis(versionId);
  const number = (value: number) =>
    new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(value);
  const title = (
    code: string,
    fallback: "analysis.otherMetric" | "analysis.otherFinding" = "analysis.otherMetric",
  ) => {
    const key = `analysis.${code}`;
    return key in analysisCs ? t(key as AnalysisLabel) : t(fallback);
  };
  const value = (metric: TimetableMetric) => {
    if (metric.value == null) return t("analysis.unknown");
    if (["day_start", "day_end"].includes(metric.code))
      return `${String(Math.floor(metric.value / 60)).padStart(2, "0")}:${String(Math.round(metric.value % 60)).padStart(2, "0")}`;
    return t(`analysis.${metric.unit === "penalty" ? "penaltyUnit" : metric.unit}`, {
      value: number(metric.unit === "ratio" ? metric.value * 100 : metric.value),
    });
  };
  const content = (
    <div className="ui-stack">
      <ViewSwitcher
        label={t("analysis.view")}
        value={m.view}
        onChange={m.setView}
        items={[
          { id: "metrics", title: t("analysis.metrics"), icon: ChartNoAxesCombined },
          { id: "readiness", title: t("analysis.readiness"), icon: ClipboardCheck },
        ]}
      />
      {m.view === "metrics" ? (
        <>
          <div className="ui-form-grid" data-layout="filters">
            <DateRangePicker
              label={t("analysis.period")}
              value={m.period}
              onChange={m.setPeriod}
              min={m.lower || undefined}
              max={m.upper ? addDays(m.upper, -1) : undefined}
              error={m.valid ? undefined : t("analysis.invalidPeriod")}
            />
            <Select
              label={t("analysis.scope")}
              value={m.entity}
              onValueChange={(scope) => m.setScope(scope as AnalysisEntity)}
            >
              {(["school", "class", "group", "teacher", "room"] as const).map((scope) => (
                <option
                  key={scope}
                  value={scope}
                  disabled={scope === "class" && !m.planning.canSchool}
                >
                  {t(`analysis.${scope}`)}
                </option>
              ))}
            </Select>
            {m.entity !== "school" && (
              <Select
                searchable
                label={t("analysis.entity")}
                value={m.entityId}
                onValueChange={m.setEntityId}
                disabled={m.overview.loading || m.planning.loading}
              >
                <option value="">{t("analysis.choose")}</option>
                {m.options
                  .sort((a, b) => a[1].localeCompare(b[1], i18n.resolvedLanguage))
                  .map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </Select>
            )}
          </div>
          {m.overview.error ? (
            <ErrorState error={m.overview.error} onRetry={m.overview.retry} />
          ) : m.planning.errors.length ? (
            <ErrorState onRetry={m.planning.retry} />
          ) : m.entity !== "school" && !m.entityId ? (
            <EmptyState title={t("analysis.scopeHint")} />
          ) : !m.valid ? null : m.analysis.isPending ? (
            <LoadingState>{t("analysis.loading")}</LoadingState>
          ) : m.analysis.isError ? (
            <ErrorState error={m.analysis.error} onRetry={m.analysis.refetch} />
          ) : (
            m.analysis.data && (
              <>
                <BadgeGroup>
                  <Badge kind="status" tone={m.analysis.data.complete ? "info" : "warning"}>
                    {t(m.analysis.data.complete ? "analysis.complete" : "analysis.incomplete")}
                  </Badge>
                  <ValueText>
                    {t("analysis.penalty", { value: number(m.analysis.data.soft_penalty) })}
                  </ValueText>
                </BadgeGroup>
                <p>{t("analysis.scoreHint")}</p>
                <PlanningRules
                  checked={m.analysis.data.scope.rules}
                  unsupported={m.analysis.data.scope.unsupported_rules}
                />
                {!!m.analysis.data.total_issues && (
                  <details>
                    <DisclosureSummary>
                      {t("commands.findingCount", { count: m.analysis.data.total_issues })}
                    </DisclosureSummary>
                    <PlanningIssues
                      issues={m.analysis.data.issues}
                      context={context}
                      onLocate={onLocate}
                    />
                    <Pagination
                      offset={m.issueOffset}
                      count={m.analysis.data.issues.length}
                      total={m.analysis.data.total_issues}
                      pageSize={20}
                      onChange={m.setIssueOffset}
                      pending={m.analysis.isFetching}
                    />
                  </details>
                )}
                {!!m.analysis.data.data_gaps.length && (
                  <ul>
                    {m.analysis.data.data_gaps.map((code) => (
                      <li key={code}>{title(code, "analysis.otherFinding")}</li>
                    ))}
                  </ul>
                )}
                {!m.analysis.data.metrics.length ? (
                  <EmptyState title={t("analysis.empty")} />
                ) : (
                  <ul className="ui-plain-list">
                    {m.analysis.data.metrics.map((metric) => (
                      <RecordRow
                        key={`${m.analysis.data?.revision}:${JSON.stringify(metric)}`}
                        title={title(metric.code)}
                        metadata={
                          <>
                            <ValueText>{value(metric)}</ValueText>
                            <Badge
                              kind="status"
                              tone={metric.status === "verified" ? "neutral" : "warning"}
                            >
                              {t(
                                metric.status === "verified"
                                  ? "analysis.verified"
                                  : metric.status === "not_evaluated"
                                    ? "analysis.not_evaluated"
                                    : "analysis.incompleteMetric",
                              )}
                            </Badge>
                            <MetricContext metric={metric} model={m} />
                            {metric.denominator != null && (
                              <ValueText>
                                {t("analysis.denominator", { value: number(metric.denominator) })}
                              </ValueText>
                            )}
                            {metric.weight != null && (
                              <ValueText>
                                {t("analysis.weight", { value: number(metric.weight) })}
                              </ValueText>
                            )}
                            {metric.penalty != null && (
                              <ValueText>
                                {t("analysis.contribution", { value: number(metric.penalty) })}
                              </ValueText>
                            )}
                          </>
                        }
                      >
                        <MetricSources metric={metric} model={m} onLocate={onLocate} />
                      </RecordRow>
                    ))}
                  </ul>
                )}
                <Pagination
                  offset={m.offset}
                  count={m.analysis.data.metrics.length}
                  total={m.analysis.data.total_metrics}
                  onChange={m.setOffset}
                  pending={m.analysis.isFetching}
                />
              </>
            )
          )}
        </>
      ) : (
        <>
          <p>{t("analysis.readinessHint")}</p>
          <ChoiceGroup
            label={t("analysis.findingStatus")}
            value={m.readinessFilters.status ?? ""}
            onChange={(value) =>
              m.setReadinessFilters({ ...m.readinessFilters, status: value || undefined })
            }
            options={[
              { value: "", label: t("analysis.allFindings") },
              ...(["proven_shortage", "incomplete", "not_proven", "verified_bound"] as const).map(
                (value) => ({ value, label: t(`analysis.${value}`) }),
              ),
            ]}
          />
          {m.readiness.isPending ? (
            <LoadingState>{t("analysis.loading")}</LoadingState>
          ) : m.readiness.isError ? (
            <ErrorState error={m.readiness.error} onRetry={m.readiness.refetch} />
          ) : (
            m.readiness.data && (
              <>
                <ValueGroup>
                  <ValueText>
                    {t("analysis.findingTotal", { count: m.readiness.data.total_findings })}
                  </ValueText>
                  <ValueText tone={m.readiness.data.blocking_count ? "danger" : "neutral"}>
                    {t("analysis.findingBlocking", { count: m.readiness.data.blocking_count })}
                  </ValueText>
                  <ValueText tone={m.readiness.data.incomplete_count ? "warning" : "neutral"}>
                    {t("analysis.findingIncomplete", { count: m.readiness.data.incomplete_count })}
                  </ValueText>
                </ValueGroup>
                {!m.readiness.data.findings.length ? (
                  <EmptyState title={t("analysis.readinessEmpty")} />
                ) : (
                  <ul className="ui-plain-list">
                    {m.readiness.data.findings.map((finding) => (
                      <RecordRow
                        key={`${m.readiness.data?.revision}:${JSON.stringify(finding)}`}
                        title={title(finding.code, "analysis.otherFinding")}
                        metadata={
                          <>
                            <Badge
                              kind="status"
                              tone={
                                finding.status === "proven_shortage"
                                  ? "danger"
                                  : finding.status === "verified_bound"
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {t(
                                finding.status === "incomplete"
                                  ? "analysis.incompleteMetric"
                                  : `analysis.${finding.status}`,
                              )}
                            </Badge>
                            {finding.resource_type === "teacher" && finding.resource_id && (
                              <Badge kind="person">
                                {m.names.users?.[finding.resource_id] ?? t("analysis.teacher")}
                              </Badge>
                            )}
                            {finding.room_type_code && (
                              <Badge kind="room">{finding.room_type_code}</Badge>
                            )}
                            {finding.cycle_week_id && (
                              <Badge kind="week">
                                {
                                  m.overview.weeks.find((row) => row.id === finding.cycle_week_id)
                                    ?.code
                                }
                              </Badge>
                            )}
                          </>
                        }
                        actions={
                          onPrepare &&
                          finding.status !== "verified_bound" && (
                            <Button
                              variant="secondary"
                              onClick={() =>
                                onPrepare(
                                  finding.resource_type === "block"
                                    ? "blocks"
                                    : finding.resource_type === "group"
                                      ? "groups"
                                      : finding.resource_type === "calendar"
                                        ? "calendar"
                                        : finding.resource_type === "assignment"
                                          ? "teaching"
                                          : "setup",
                                )
                              }
                            >
                              {t("analysis.prepare")}
                            </Button>
                          )
                        }
                      >
                        {(finding.required_periods != null ||
                          finding.available_periods != null) && (
                          <p>
                            {t("analysis.capacity", {
                              required:
                                finding.required_periods == null
                                  ? t("analysis.unknown")
                                  : number(finding.required_periods),
                              available:
                                finding.available_periods == null
                                  ? t("analysis.unknown")
                                  : number(finding.available_periods),
                            })}
                          </p>
                        )}
                        {(finding.issues ?? []).map((issue) => (
                          <p key={JSON.stringify(issue)}>{issue.message}</p>
                        ))}
                      </RecordRow>
                    ))}
                  </ul>
                )}
                <Pagination
                  offset={m.readinessOffset}
                  count={m.readiness.data.findings.length}
                  total={m.readiness.data.total}
                  onChange={m.setReadinessOffset}
                  pending={m.readiness.isFetching}
                />
              </>
            )
          )}
        </>
      )}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader title={t("analysis.open")} description={t("analysis.description")} />
      {content}
    </Panel>
  ) : (
    <Dialog
      open
      title={t("analysis.open")}
      description={t("analysis.description")}
      onClose={onClose}
      showCancel
      size="wide"
    >
      {content}
    </Dialog>
  );
}

function MetricContext({ metric, model }: { metric: TimetableMetric; model: Model }) {
  const { t } = useTranslation("timetable");
  const p = metric.parameters ?? {};
  const date = p.date ?? p.first_date;
  const id =
    typeof p.entity_id === "string"
      ? p.entity_id
      : typeof p.teacher_id === "string"
        ? p.teacher_id
        : "";
  const person = model.names.users?.[id];
  const assignments = [
    ...new Set((metric.sources ?? []).flatMap((source) => source.teaching_assignment_ids)),
  ];
  const assignment =
    assignments.length === 1
      ? model.overview.assignments.find((row) => row.id === assignments[0])
      : undefined;
  return (
    <>
      {typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && <DateBadge value={date} />}
      {assignment && (
        <>
          <Badge kind="subject">
            {model.names.subjects?.[assignment.subject_id] ?? t("analysis.unknown")}
          </Badge>
          <Badge kind="group">
            {model.names.teaching_groups?.[assignment.group_id] ?? t("analysis.group")}
          </Badge>
          {!id && (
            <Badge kind="person">
              {model.names.users?.[assignment.teacher_id] ?? t("analysis.teacher")}
            </Badge>
          )}
        </>
      )}
      {id && (
        <Badge kind="person">
          {person ?? t(p.entity_type === "student" ? "analysis.student" : "analysis.teacher")}
        </Badge>
      )}
      {typeof p.room_id === "string" && (
        <Badge kind="room">{model.names.rooms?.[p.room_id] ?? t("analysis.room")}</Badge>
      )}
      {typeof p.group_id === "string" && (
        <Badge kind="group">
          {model.names.teaching_groups?.[p.group_id] ?? t("analysis.group")}
        </Badge>
      )}
      {typeof p.subject_id === "string" && (
        <Badge kind="subject">
          {model.names.subjects?.[p.subject_id] ?? t("analysis.unknown")}
        </Badge>
      )}
      {(metric.sources ?? []).map(
        (source) =>
          source.cycle_week_id && (
            <Badge key={source.cycle_week_id} kind="week">
              {model.overview.weeks.find((row) => row.id === source.cycle_week_id)?.code}
            </Badge>
          ),
      )}
    </>
  );
}

function MetricSources({
  metric,
  model,
  onLocate,
}: {
  metric: TimetableMetric;
  model: Model;
  onLocate: (id: string, week: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const ids = [...new Set((metric.sources ?? []).flatMap((source) => source.entry_ids))];
  const entries = model.overview.entries.filter((row) => ids.includes(row.id));
  return (
    <details>
      <DisclosureSummary>{t("analysis.sources")}</DisclosureSummary>
      {!entries.length ? (
        <p>{t("analysis.noSources")}</p>
      ) : (
        <>
          <ul className="ui-plain-list">
            {entries.slice(offset, offset + 10).map((entry) => {
              const assignment = model.overview.assignments.find(
                (row) => row.id === entry.teaching_assignment_id,
              );
              const slot = model.overview.slots.find((row) => row.id === entry.time_slot_id);
              return (
                <RecordRow
                  key={entry.id}
                  title={t("analysis.source", {
                    subject:
                      model.names.subjects?.[String(assignment?.subject_id)] ??
                      t("analysis.unknown"),
                    group:
                      model.names.teaching_groups?.[String(assignment?.group_id)] ??
                      t("analysis.group"),
                  })}
                  metadata={
                    <>
                      <Badge kind="time">
                        {weekdays()[Number(entry.day_of_week) - 1]}{" "}
                        {String(slot?.start_time ?? "").slice(0, 5)}
                      </Badge>
                      {assignment?.teacher_id && (
                        <Badge kind="person">{model.names.users?.[assignment.teacher_id]}</Badge>
                      )}
                      {entry.room_id && (
                        <Badge kind="room">
                          {model.names.rooms?.[String(entry.room_id)] ?? t("analysis.room")}
                        </Badge>
                      )}
                    </>
                  }
                  actions={
                    <Button
                      variant="secondary"
                      onClick={() => onLocate(String(entry.id), String(entry.cycle_week_id))}
                    >
                      {t("analysis.locate")}
                    </Button>
                  }
                />
              );
            })}
          </ul>
          <Pagination
            offset={offset}
            count={entries.slice(offset, offset + 10).length}
            total={entries.length}
            pageSize={10}
            onChange={setOffset}
          />
        </>
      )}
    </details>
  );
}
