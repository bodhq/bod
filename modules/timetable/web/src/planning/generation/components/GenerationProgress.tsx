import type {
  GenerationPreview,
  GenerationResult,
  GenerationRunRead,
} from "@bod/api-client/types.gen";

import {
  ContentColumns,
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  useSchoolClock,
  useTranslation,
} from "@bod/core";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { comparisonIssue } from "../review";
import { generationActive } from "../status";
import "./progress.css";
import { QualityHistory } from "./QualityHistory";

type Label = {
  [K in keyof typeof analysisCs]: (typeof analysisCs)[K] extends `${string}{{${string}` ? never : K;
}[keyof typeof analysisCs];

export function GenerationDiagnostics({
  result,
  comparison,
}: {
  result: GenerationResult;
  comparison?: GenerationPreview | null;
}) {
  const { t, i18n } = useTranslation("timetable");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const stats = result.search_statistics;
  const totals = new Map<string, number>();
  for (const component of result.score_breakdown)
    totals.set(component.code, (totals.get(component.code) ?? 0) + component.penalty);
  const rows = [...totals]
    .map(([code, penalty]) => ({ code, penalty }))
    .filter((row) => row.penalty > 0)
    .sort((a, b) => b.penalty - a.penalty);
  return (
    <div className="ui-stack">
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
          <p>{t("generator.scoreBreakdownHint")}</p>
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
                label: t("generator.preferenceScore"),
                render: (row) => number.format(row.penalty),
              },
              {
                key: "share",
                label: t("generator.scoreShare"),
                render: (row) =>
                  new Intl.NumberFormat(i18n.resolvedLanguage, {
                    style: "percent",
                    maximumFractionDigits: 1,
                  }).format(result.soft_penalty > 0 ? row.penalty / result.soft_penalty : 0),
              },
            ]}
          />
        </DetailSection>
      )}
    </div>
  );
}

export function GenerationProgress({ run, result }: ProgressProps) {
  const active = generationActive(run);
  const end = run.finished_at ? Date.parse(run.finished_at) : null;
  const metrics = active ? (
    <LiveProgress run={run} result={result} />
  ) : (
    <ProgressDetails run={run} result={result} now={end} />
  );
  const history = result?.quality_history ?? [];
  const latest = history.at(-1);
  if (!result?.complete || !latest?.complete) return metrics;
  // zmena pokryti uceben nebo dotace zacina nove srovnatelne obdobi
  const points = history.filter(
    (point) =>
      point.complete &&
      point.missing_rooms === latest.missing_rooms &&
      point.required_periods === latest.required_periods &&
      point.placed_periods === latest.placed_periods,
  );
  return (
    <ContentColumns layout="paired">
      {metrics}
      <QualityHistory points={points} active={active} now={end ?? Date.parse(latest.recorded_at)} />
    </ContentColumns>
  );
}

type ProgressProps = { run: GenerationRunRead; result?: GenerationResult | null };

function LiveProgress(props: ProgressProps) {
  const clock = useSchoolClock(1000);
  return <ProgressDetails {...props} now={clock?.now ?? null} />;
}

function ProgressDetails({ run, result, now }: ProgressProps & { now: number | null }) {
  const { t } = useTranslation("timetable");
  const duration = (start: string) => {
    const seconds = Math.max(
      0,
      Math.floor(((now ?? Date.parse(start)) - Date.parse(start)) / 1000),
    );
    const minutes = Math.floor(seconds / 60);
    return seconds < 60
      ? t("generator.elapsedSeconds", { count: seconds })
      : minutes < 60
        ? t("generator.elapsedMinutes", { minutes, seconds: seconds % 60 })
        : t("generator.elapsedValue", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  };
  const latest = result?.quality_history?.at(-1);
  const active = generationActive(run);
  const lastChange = result?.last_improvement_at;
  const previousAttempt =
    lastChange && run.started_at && Date.parse(lastChange) < Date.parse(run.started_at);
  const hasCoverage =
    result?.placed_periods != null &&
    result.required_periods != null &&
    result.required_periods > 0;
  if (!result && !run.started_at) return null;
  const metrics = [
    ...(run.started_at && now
      ? [
          {
            key: "duration",
            label: t(run.attempt > 1 ? "generator.thisAttempt" : "generator.elapsed"),
            value: duration(run.started_at),
          },
        ]
      : []),
    ...(active && !result?.complete && now && run.search_progress?.changed_at
      ? [
          {
            key: "phaseTime",
            label: t("generator.phaseDuration"),
            value: duration(run.search_progress.changed_at),
          },
        ]
      : []),
    ...(hasCoverage
      ? [
          {
            key: "placed",
            label: t("generator.placedLabel"),
            value: t("generator.placedValue", {
              placed: result.placed_periods ?? 0,
              required: result.required_periods ?? 0,
            }),
          },
        ]
      : []),
    ...(latest?.missing_rooms
      ? [{ key: "rooms", label: t("generator.missingRooms"), value: latest.missing_rooms }]
      : []),
    ...(result?.progress_tracking_started_at
      ? [
          {
            key: "improvements",
            label: t("generator.improvements"),
            value: result.improvement_count ?? 0,
          },
        ]
      : []),
    ...((!active || previousAttempt) && result?.last_improvement_at
      ? [
          {
            key: "lastImproved",
            label: t(
              previousAttempt && active ? "generator.previousAttempt" : "generator.lastImproved",
            ),
            value: <DateText value={result.last_improvement_at} includeTime />,
          },
        ]
      : []),
    ...(now && latest && lastChange && !previousAttempt && active
      ? [
          {
            key: "latest",
            label: t("generator.sinceImprovement"),
            value: duration(lastChange),
          },
        ]
      : []),
  ];
  return (
    <dl className="generation-metrics">
      {metrics.map((item) => (
        <div key={item.key}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
