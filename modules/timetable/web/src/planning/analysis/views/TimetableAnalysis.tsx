import type { TimetableMetric } from "@bod/api-client/types.gen";
import type { AnalysisEntity, AnalysisPosition } from "../hooks/useTimetableAnalysis";

import {
  addDays,
  Button,
  ChoiceGroup,
  ClearFiltersButton,
  DataTable,
  DateRangePicker,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  FormGrid,
  InfoButton,
  LoadingState,
  LoadMore,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  Stack,
  SupportingText,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { ChartNoAxesCombined, ClipboardCheck } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";

import { weekdays } from "../../../grid/names";
import { cs as analysisCs } from "../../../i18n/planning/analysis";
import {
  AnalysisSummary,
  MetricMeter,
  MetricSourcesButton,
  MetricValue,
  metricHasSources,
} from "../components/AnalysisSummary";
import { PlanningIssues } from "../components/PlanningIssues";
import { PlanningRules } from "../components/PlanningRules";
import { metricIdentity, useAnalysisReturn } from "../hooks/useAnalysisReturn";
import { useTimetableAnalysis } from "../hooks/useTimetableAnalysis";

const readinessStatuses = [
  "proven_shortage",
  "incomplete",
  "not_proven",
  "verified_bound",
] as const;

type Model = ReturnType<typeof useTimetableAnalysis>;

type AnalysisLabel = {
  [K in keyof typeof analysisCs]: (typeof analysisCs)[K] extends `${string}{{${string}` ? never : K;
}[keyof typeof analysisCs];

export function TimetableAnalysis({
  versionId,
  position,
  rememberPosition,
  context,
  onClose,
  onLocate,
  onPrepare,
  embedded = false,
}: {
  versionId: string;
  position?: AnalysisPosition;
  rememberPosition: (position: AnalysisPosition | undefined) => void;
  context?: ComponentProps<typeof PlanningIssues>["context"];
  onClose: () => void;
  embedded?: boolean;
  onLocate: (id: string, week: string) => void;
  onPrepare?: (step: string) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const m = useTimetableAnalysis(versionId, position);
  const origin = useAnalysisReturn(position, m);
  const findingList = useRef<HTMLUListElement>(null);
  const [details, setDetails] = useState<"info" | "issues" | null>(
    origin.finding ? "issues" : null,
  );
  const [pickedMetric, setSelectedMetric] = useState<TimetableMetric | null>(null);
  const selectedMetric = pickedMetric ?? origin.metric;
  const showMetric = (metric: TimetableMetric | null) => {
    rememberPosition(undefined);
    setSelectedMetric(metric);
  };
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
    if (metric.code === "day_span" || metric.code.endsWith("_max_day_span")) {
      const total = Math.round(metric.value);
      return t("analysis.duration", { hours: Math.floor(total / 60), minutes: total % 60 });
    }
    return t(`analysis.${metric.unit === "penalty" ? "penaltyUnit" : metric.unit}`, {
      value: number(metric.unit === "ratio" ? metric.value * 100 : metric.value),
      count: metric.value,
    });
  };
  const content = (
    <Stack>
      <div className="timetable-navigation">
        <ViewSwitcher
          label={t("analysis.view")}
          value={m.view}
          onChange={m.setView}
          items={[
            { id: "metrics", title: t("analysis.metrics"), icon: ChartNoAxesCombined },
            { id: "readiness", title: t("analysis.readiness"), icon: ClipboardCheck },
          ]}
        />
      </div>
      {m.view === "metrics" ? (
        <>
          <FormGrid layout="filters">
            <Select
              label={t("analysis.metricView")}
              value={m.metricView}
              onValueChange={m.setMetricView}
            >
              <option value="summary">{t("analysis.summary")}</option>
              {m.entity !== "room" && <option value="gaps">{t("analysis.gaps")}</option>}
              {m.entity !== "room" && <option value="day_span">{t("analysis.daySpanView")}</option>}
              <option value="cycle_workload_coverage">{t("analysis.coverageView")}</option>
              <option value="room_utilization">{t("analysis.room_utilization")}</option>
              <option value="all">{t("analysis.allMetrics")}</option>
            </Select>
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
          </FormGrid>
          {m.dailyMetric && m.entity === "school" && (
            <ChoiceGroup
              variant="filter"
              label={t("analysis.audience")}
              value={m.metricEntity}
              onChange={m.setAudience}
              options={[
                { value: "teacher", label: t("analysis.teachers") },
                { value: "student", label: t("analysis.students") },
              ]}
            />
          )}
          {m.dailyMetric && <SupportingText>{t("analysis.dailyHint")}</SupportingText>}
          {m.overview.error ? (
            <ErrorState error={m.overview.error} onRetry={m.overview.retry} />
          ) : m.planning.errors.length ? (
            <ErrorState onRetry={m.planning.retry} />
          ) : m.entity !== "school" && !m.entityId ? (
            <EmptyState title={t("analysis.scopeHint")} />
          ) : !m.valid ? null : m.analysis.isPending ? (
            <LoadingState layout="list">{t("analysis.loading")}</LoadingState>
          ) : m.analysis.isError ? (
            <ErrorState error={m.analysis.error} onRetry={m.analysis.refetch} />
          ) : (
            m.analysis.data && (
              <>
                <PanelHeader
                  level="h3"
                  title={
                    <ValueText tone={m.analysis.data.complete ? "neutral" : "warning"}>
                      {t(m.analysis.data.complete ? "analysis.complete" : "analysis.incomplete")}
                    </ValueText>
                  }
                  actions={
                    <>
                      <InfoButton
                        label={t("analysis.explainShort")}
                        onClick={() => setDetails("info")}
                      />
                      {!!m.analysis.data.total_issues && (
                        <NavigationButton size="default" onClick={() => setDetails("issues")}>
                          {t("analysis.openFindingList", { count: m.analysis.data.total_issues })}
                        </NavigationButton>
                      )}
                    </>
                  }
                />
                {origin.source && origin.missing && !origin.metric && (
                  <p role="status">{t("analysis.sourceChanged")}</p>
                )}
                {!m.analysis.data.metrics.length ? (
                  <EmptyState
                    title={t(m.metricView === "gaps" ? "analysis.noGaps" : "analysis.empty")}
                  />
                ) : m.metricView === "summary" ? (
                  <AnalysisSummary
                    model={m}
                    metrics={m.analysis.data.metrics}
                    format={value}
                    onSources={showMetric}
                  />
                ) : (
                  <DataTable
                    label={t("analysis.metrics")}
                    rows={m.analysis.data.metrics.map((metric, index) => ({
                      metric,
                      id: `${index}`,
                    }))}
                    getKey={(row) => row.id}
                    columns={[
                      {
                        key: "metric",
                        label: t("analysis.metric"),
                        render: ({ metric }) => <strong>{title(metric.code)}</strong>,
                      },
                      {
                        key: "context",
                        label: t("analysis.context"),
                        render: ({ metric }) => <MetricContext metric={metric} model={m} />,
                      },
                      {
                        key: "value",
                        label: t("analysis.result"),
                        render: ({ metric }) => (
                          <Stack spacing="label">
                            <ValueGroup>
                              <MetricValue metric={metric} format={value} />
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
                            </ValueGroup>
                            <MetricMeter metric={metric} />
                          </Stack>
                        ),
                      },
                    ]}
                    actions={
                      m.analysis.data.metrics.some(metricHasSources)
                        ? ({ metric }) =>
                            metricHasSources(metric) ? (
                              <MetricSourcesButton metric={metric} onSources={showMetric} />
                            ) : null
                        : undefined
                    }
                  />
                )}
                <LoadMore {...m.analysis.continuation} />
              </>
            )
          )}
        </>
      ) : (
        <>
          <SupportingText>{t("analysis.readinessHint")}</SupportingText>
          <Select
            label={t("analysis.findingStatus")}
            value={m.readinessFilters.status ?? ""}
            onValueChange={(value) =>
              m.setReadinessFilters({
                ...m.readinessFilters,
                status: readinessStatuses.find((status) => status === value),
              })
            }
          >
            <option value="">{t("analysis.allFindings")}</option>
            {readinessStatuses.map((value) => (
              <option key={value} value={value}>
                {t(`analysis.${value}`)}
              </option>
            ))}
          </Select>
          {m.readiness.isPending ? (
            <LoadingState layout="list">{t("analysis.loading")}</LoadingState>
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
                  <EmptyState
                    title={t("analysis.readinessEmpty")}
                    action={
                      m.readinessFilters.status && (
                        <ClearFiltersButton
                          onClick={() =>
                            m.setReadinessFilters({ ...m.readinessFilters, status: undefined })
                          }
                        >
                          {t("analysis.allFindings")}
                        </ClearFiltersButton>
                      )
                    }
                  />
                ) : (
                  <ul className="ui-plain-list">
                    {m.readiness.data.findings.map((finding) => (
                      <RecordRow
                        key={`${m.readiness.data?.revision}:${JSON.stringify(finding)}`}
                        title={title(finding.code, "analysis.otherFinding")}
                        metadata={
                          <>
                            <ValueText
                              emphasis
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
                            </ValueText>
                            {finding.resource_type === "teacher" && finding.resource_id && (
                              <ValueText kind="person">
                                {m.names.users?.[finding.resource_id] ?? t("analysis.teacher")}
                              </ValueText>
                            )}
                            {finding.room_type_code && (
                              <ValueText kind="room">{finding.room_type_code}</ValueText>
                            )}
                            {finding.cycle_week_id && (
                              <ValueText kind="week">
                                {
                                  m.overview.weeks.find((row) => row.id === finding.cycle_week_id)
                                    ?.code
                                }
                              </ValueText>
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
                <LoadMore {...m.readiness.continuation} />
              </>
            )
          )}
        </>
      )}
      {details && m.analysis.data && (
        <Dialog
          open
          title={
            details === "info"
              ? t("analysis.explain")
              : m.findings.continuation.hasMore
                ? t("analysis.findingProgress", {
                    loaded: m.findings.continuation.loaded,
                    total: m.analysis.data.total_issues,
                  })
                : t("analysis.findings")
          }
          contentKey={details}
          onClose={() => {
            rememberPosition(undefined);
            setDetails(null);
          }}
          showCancel
          size={details === "info" ? "standard" : "wide"}
        >
          <Stack>
            {details === "info" ? (
              <>
                <p>{t("analysis.penalty", { value: number(m.analysis.data.soft_penalty) })}</p>
                <SupportingText>{t("analysis.scoreHint")}</SupportingText>
                <PlanningRules
                  checked={m.analysis.data.scope.rules}
                  unsupported={m.analysis.data.scope.unsupported_rules}
                />
                {!!m.analysis.data.data_gaps.length && (
                  <ul>
                    {m.analysis.data.data_gaps.map((code) => (
                      <li key={code}>{title(code, "analysis.otherFinding")}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                {origin.missing && <p role="status">{t("analysis.findingChanged")}</p>}
                <PlanningIssues
                  listRef={findingList}
                  returnTarget={origin.finding}
                  grouped={false}
                  issues={m.findings.data?.issues ?? m.analysis.data.issues}
                  context={context}
                  onLocate={
                    m.findings.isPlaceholderData
                      ? undefined
                      : (id, week, finding) => {
                          rememberPosition({
                            ...m.position,
                            target: { kind: "finding", key: finding },
                          });
                          onLocate(id, week);
                        }
                  }
                />
                <LoadMore listRef={findingList} {...m.findings.continuation} />
              </>
            )}
          </Stack>
        </Dialog>
      )}
      {selectedMetric && (
        <Dialog
          open
          title={title(selectedMetric.code)}
          onClose={() => showMetric(null)}
          showCancel
          size="wide"
        >
          <Stack>
            <MetricContext metric={selectedMetric} model={m} />
            <p>{value(selectedMetric)}</p>
            {origin.source && origin.missing && <p role="status">{t("analysis.sourceChanged")}</p>}
            <MetricSources
              origin={origin.source}
              metric={selectedMetric}
              model={m}
              onLocate={(id, week) => {
                rememberPosition({
                  ...m.position,
                  target: { kind: "metric", key: metricIdentity(selectedMetric), entryId: id },
                });
                onLocate(id, week);
              }}
            />
          </Stack>
        </Dialog>
      )}
    </Stack>
  );
  return embedded ? (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("analysis.open")}
        description={t("analysis.description")}
      />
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
    <ValueGroup>
      {typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && <DateText value={date} />}
      {assignment && (
        <>
          <span>{model.names.subjects?.[assignment.subject_id] ?? t("analysis.unknown")}</span>
          <span>{model.names.teaching_groups?.[assignment.group_id] ?? t("analysis.group")}</span>
          {!id && (
            <span>{model.names.users?.[assignment.teacher_id] ?? t("analysis.teacher")}</span>
          )}
        </>
      )}
      {id && (
        <span>
          {person ?? t(p.entity_type === "student" ? "analysis.student" : "analysis.teacher")}
        </span>
      )}
      {typeof p.room_id === "string" && (
        <span>{model.names.rooms?.[p.room_id] ?? t("analysis.room")}</span>
      )}
      {typeof p.group_id === "string" && (
        <span>{model.names.teaching_groups?.[p.group_id] ?? t("analysis.group")}</span>
      )}
      {typeof p.subject_id === "string" && (
        <span>{model.names.subjects?.[p.subject_id] ?? t("analysis.unknown")}</span>
      )}
      {(metric.sources ?? []).map(
        (source) =>
          source.cycle_week_id && (
            <span key={source.cycle_week_id}>
              {model.overview.weeks.find((row) => row.id === source.cycle_week_id)?.code}
            </span>
          ),
      )}
    </ValueGroup>
  );
}

function MetricSources({
  origin,
  metric,
  model,
  onLocate,
}: {
  origin?: ReturnType<typeof useAnalysisReturn>["source"];
  metric: TimetableMetric;
  model: Model;
  onLocate: (id: string, week: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const sourceList = useRef<HTMLUListElement>(null);
  const ids = new Set((metric.sources ?? []).flatMap((source) => source.entry_ids ?? []));
  const entries = model.overview.entries.filter((row) => ids.has(row.id));
  const pageSize = 10;
  const [offset, setOffset] = useState(() => {
    const index = origin ? entries.findIndex((row) => row.id === origin.entryId) : 0;
    return Math.max(0, Math.floor(index / pageSize) * pageSize);
  });
  return (
    <>
      {!entries.length ? (
        <p>{t("analysis.noSources")}</p>
      ) : (
        <>
          <ul ref={sourceList} className="ui-plain-list">
            {entries.slice(0, offset + pageSize).map((entry) => {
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
                      <ValueText kind="time">
                        {weekdays()[Number(entry.day_of_week) - 1]}{" "}
                        {String(slot?.start_time ?? "").slice(0, 5)}
                      </ValueText>
                      {assignment?.teacher_id && (
                        <ValueText kind="person">
                          {model.names.users?.[assignment.teacher_id]}
                        </ValueText>
                      )}
                      {entry.room_id && (
                        <ValueText kind="room">
                          {model.names.rooms?.[String(entry.room_id)] ?? t("analysis.room")}
                        </ValueText>
                      )}
                    </>
                  }
                  actions={
                    <NavigationButton
                      size="default"
                      ref={origin?.entryId === entry.id ? origin.ref : undefined}
                      onClick={() => onLocate(String(entry.id), String(entry.cycle_week_id))}
                    >
                      {t("analysis.locate")}
                    </NavigationButton>
                  }
                />
              );
            })}
          </ul>
          <MoreRows
            listRef={sourceList}
            offset={offset}
            total={entries.length}
            pageSize={pageSize}
            onChange={setOffset}
          />
        </>
      )}
    </>
  );
}
