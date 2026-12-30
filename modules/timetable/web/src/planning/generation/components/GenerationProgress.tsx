import type {
  GenerationPlacementChanges,
  GenerationPreview,
  GenerationResult,
  GenerationRunRead,
} from "@bod/api-client/types.gen";

import {
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  Panel,
  ProgressMeter,
  Stack,
  SupportingText,
  useSchoolClock,
  useTranslation,
  ValueText,
} from "@bod/core";
import { Activity } from "lucide-react";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { comparisonIssue, generationRisks } from "../review";
import { generationActive, generationStatus } from "../status";
import "./progress.css";
import { QualityHistory } from "./QualityHistory";

type Label = {
  [K in keyof typeof analysisCs]: (typeof analysisCs)[K] extends `${string}{{${string}` ? never : K;
}[keyof typeof analysisCs];

function rankedPenalties(result: GenerationResult) {
  const totals = new Map<string, number>();
  for (const component of result.score_breakdown)
    totals.set(component.code, (totals.get(component.code) ?? 0) + component.penalty);
  return [...totals]
    .map(([code, penalty]) => ({ code, penalty }))
    .filter((row) => row.penalty > 0)
    .sort((a, b) => b.penalty - a.penalty);
}

export function ProposalAdvice({ result }: { result: GenerationResult }) {
  const { t } = useTranslation("timetable");
  if (!result.complete) return null;
  const missing = result.quality_history?.at(-1)?.missing_rooms;
  const issues = [...(result.issues ?? []), ...(result.acceptance_warnings ?? [])];
  const risks = generationRisks(issues);
  if (missing || issues.some((issue) => issue.code === "room_missing"))
    return <SupportingText tone="warning">{t("generator.reviewRoomsFirst")}</SupportingText>;
  if (
    !result.verification_complete ||
    result.confirmation_required ||
    risks.errors.length > 0 ||
    risks.unknown.length > 0
  )
    return <SupportingText tone="warning">{t("generator.reviewFirst")}</SupportingText>;
  if (result.soft_penalty === 0)
    return <SupportingText>{t("generator.reviewZero")}</SupportingText>;
  const driver = rankedPenalties(result)[0];
  const key = `analysis.${driver?.code}`;
  return (
    <Stack spacing="label">
      {driver && key in analysisCs && (
        <strong>{t("generator.reviewDriver", { rule: t(key as Label) })}</strong>
      )}
      <SupportingText>
        {t(result.optimality_proven ? "generator.reviewOptimal" : "generator.reviewTradeoff")}
      </SupportingText>
    </Stack>
  );
}

export function GenerationDiagnostics({
  result,
  comparison,
}: {
  result: GenerationResult;
  comparison?: GenerationPreview | null;
}) {
  const { t, i18n } = useTranslation("timetable");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const stats = result.search_statistics;
  const rows = rankedPenalties(result);
  return (
    <Stack>
      <DetailList
        items={[
          {
            key: "optimal",
            label: t("generator.optimality"),
            value: t(
              result.optimality_proven
                ? "generator.optimalityProven"
                : "generator.optimalityUnknown",
            ),
          },
          ...(result.progress_tracking_started_at
            ? [
                {
                  key: "tracking",
                  label: t("generator.trackingSince"),
                  value: <DateText value={result.progress_tracking_started_at} includeTime />,
                },
                {
                  key: "improvements",
                  label: t("generator.improvements"),
                  value: number.format(result.improvement_count ?? 0),
                },
              ]
            : []),
        ]}
      />
      {stats && (
        <DetailSection title={t("generator.searchStatistics")}>
          <p>
            {t(
              stats.optimality_proven
                ? "generator.searchMinimum"
                : "generator.searchStatisticsHint",
            )}
          </p>
          <DetailList
            items={[
              {
                key: "modelProof",
                label: t("generator.modelProof"),
                value: t(
                  stats.optimality_proven
                    ? "generator.optimalityProven"
                    : "generator.optimalityUnknown",
                ),
              },
              {
                key: "objective",
                label: t("generator.searchObjective"),
                value: number.format(stats.objective),
              },
              {
                key: "bound",
                label: t("generator.searchBound"),
                value: number.format(stats.best_bound),
              },
              {
                key: "gap",
                label: t("generator.searchGap"),
                value: t("generator.searchGapValue", {
                  points: number.format(Math.max(0, stats.objective - stats.best_bound)),
                  percent: new Intl.NumberFormat(i18n.resolvedLanguage, {
                    style: "percent",
                    maximumSignificantDigits: 4,
                  }).format(stats.relative_gap),
                }),
              },
            ]}
          />
        </DetailSection>
      )}
      {!result.progress_tracking_started_at && <p>{t("generator.progressUnavailable")}</p>}

      {comparison && !comparisonIssue(comparison) && (
        <DetailList
          items={(["soft_penalty", "gap_penalty", "late_end_penalty"] as const).map((key) => ({
            key,
            label: t(`generator.quality.${key}`),
            value: t("generator.beforeAfter", {
              before: number.format(comparison.before_quality[key]),
              after: number.format(comparison.after_quality[key]),
            }),
          }))}
        />
      )}

      {!!rows.length && (
        <DetailSection title={t("generator.scoreBreakdown")}>
          <SupportingText>{t("generator.scoreBreakdownHint")}</SupportingText>
          <DataTable
            label={t("generator.scoreBreakdown")}
            rows={rows}
            getKey={(row) => row.code}
            columns={[
              {
                key: "rule",
                label: t("generator.scoreRule"),
                render: (row) => {
                  const key = `analysis.${row.code}`;
                  return key in analysisCs ? t(key as Label) : t("analysis.otherMetric");
                },
              },
              {
                key: "penalty",
                numeric: true,
                label: t("generator.preferenceScore"),
                render: (row) => number.format(row.penalty),
              },
              {
                key: "share",
                numeric: true,
                label: t("generator.scoreShare"),
                render: (row) =>
                  share.format(result.soft_penalty > 0 ? row.penalty / result.soft_penalty : 0),
              },
            ]}
          />
        </DetailSection>
      )}
    </Stack>
  );
}

export function GenerationProgress({
  run,
  result,
  changes,
  stale = false,
}: ProgressProps & { stale?: boolean; changes?: GenerationPlacementChanges | null }) {
  const { t } = useTranslation("timetable");
  const active = generationActive(run);
  const history = result?.quality_history ?? [];
  const latest = history.at(-1);
  // srovnatelne jsou jen navrhy se stejnou dotaci a pokrytim uceben
  const points =
    result?.complete && latest?.complete
      ? history.filter(
          (point) =>
            point.complete &&
            point.missing_rooms === latest.missing_rooms &&
            point.required_periods === latest.required_periods &&
            point.placed_periods === latest.placed_periods,
        )
      : [];
  if (!run.started_at && !result && (!active || (run.status === "queued" && run.attempt > 0)))
    return null;
  return (
    <Panel surface="card" className="generation-progress">
      <div className="generation-overview">
        {active ? (
          <LiveProgress run={run} result={result} />
        ) : (
          <ProgressDetails
            run={run}
            result={result}
            now={run.finished_at ? Date.parse(run.finished_at) : null}
          />
        )}
        {points.length > 1 && <QualityHistory points={points} active={active} />}
      </div>
      {!stale &&
        !run.accepted_at &&
        !(active && run.cancel_requested) &&
        result?.complete &&
        ((run.status === "running" &&
          !result.blocking_reasons?.some((reason) => reason !== "run_not_succeeded")) ||
          (!active && result.can_accept)) && <ProposalAdvice result={result} />}
      {active && result?.complete && changes && (
        <div className="generation-proposal">
          <strong>
            {changes.changed || changes.added || changes.removed
              ? t("generator.changedRecords", { ...changes })
              : t("generator.noPlacementChanges")}
          </strong>
        </div>
      )}
    </Panel>
  );
}

type ProgressProps = { run: GenerationRunRead; result?: GenerationResult | null };

function LiveProgress(props: ProgressProps) {
  const clock = useSchoolClock(1000);
  return <ProgressDetails {...props} now={clock?.now ?? null} />;
}

function ProgressDetails({ run, result, now }: ProgressProps & { now: number | null }) {
  const { t, i18n } = useTranslation("timetable");
  const duration = (start: string) =>
    formatDuration(
      Math.max(0, Math.floor(((now ?? Date.parse(start)) - Date.parse(start)) / 1000)),
    );
  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    return seconds < 60
      ? t("generator.elapsedSeconds", { count: seconds })
      : minutes < 60
        ? t("generator.elapsedMinutes", { minutes, seconds: seconds % 60 })
        : t("generator.elapsedValue", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  };
  const lastChange = result?.last_improvement_at;
  const previous =
    lastChange && run.started_at && Date.parse(lastChange) < Date.parse(run.started_at);
  const active = generationActive(run);
  const queued = run.status === "queued";
  const phase = run.search_progress;
  const placed = result?.placed_periods;
  const required = result?.required_periods;
  const missing = result?.quality_history?.at(-1)?.missing_rooms;
  const started = queued
    ? (phase?.changed_at ?? (run.attempt === 0 ? run.created_at : null))
    : run.started_at;
  return (
    <div className="generation-stats">
      {active && !queued && !run.cancel_requested && (
        <div className="generation-phase">
          <Activity size={18} aria-hidden="true" />
          <strong role="status">{t(generationStatus(run, result))}</strong>
          {phase && now && (
            <span>
              <span className="sr-only">{t("generator.phaseDuration")} </span>
              {duration(phase.changed_at)}
            </span>
          )}
        </div>
      )}
      <dl className="generation-metrics">
        {placed != null && required != null && required > 0 && (
          <div>
            <dt>{t("generator.placedLabel")}</dt>
            <dd>
              {t("generator.placedValue", { placed, required })}
              {placed < required && (
                <ProgressMeter label={t("generator.placedLabel")} value={placed} max={required} />
              )}
            </dd>
          </div>
        )}
        {placed != null && required != null && required > 0 && (
          <div>
            <dt>{t("generator.remainingPeriods")}</dt>
            <dd>{Math.max(0, required - placed)}</dd>
          </div>
        )}
        {!!missing && (
          <div>
            <dt>{t("generator.missingRooms")}</dt>
            <dd>
              <ValueText tone="warning" emphasis>
                {missing}
              </ValueText>
            </dd>
          </div>
        )}
        {started && now && (
          <div>
            <dt>
              {t(
                queued
                  ? "generator.waitTime"
                  : run.attempt > 1
                    ? "generator.thisAttempt"
                    : "generator.elapsed",
              )}
            </dt>
            <dd>
              {duration(started)}
              {!queued && typeof run.request.time_limit_seconds === "number" && (
                <SupportingText as="span">
                  {t("generator.budgetUsed", {
                    limit: formatDuration(run.request.time_limit_seconds),
                  })}
                </SupportingText>
              )}
            </dd>
          </div>
        )}
        {active && !queued && !result?.complete && run.evaluated_nodes > 0 && (
          <div>
            <dt>{t("generator.branches")}</dt>
            <dd>{run.evaluated_nodes.toLocaleString(i18n.resolvedLanguage)}</dd>
          </div>
        )}
        {result?.complete && (result.quality_history?.length ?? 0) > 0 && (
          <div>
            <dt>{t("generator.bestScore")}</dt>
            <dd>{result.soft_penalty.toLocaleString(i18n.resolvedLanguage)}</dd>
          </div>
        )}
        {result?.progress_tracking_started_at && (
          <div>
            <dt>{t("generator.improvements")}</dt>
            <dd>{result.improvement_count ?? 0}</dd>
          </div>
        )}
        {lastChange && (
          <div>
            <dt>
              {t(
                active && previous
                  ? "generator.previousAttempt"
                  : active && now
                    ? "generator.sinceImprovement"
                    : "generator.lastImproved",
              )}
            </dt>
            <dd>
              {active && now && !previous ? (
                duration(lastChange)
              ) : (
                <DateText value={lastChange} includeTime />
              )}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
