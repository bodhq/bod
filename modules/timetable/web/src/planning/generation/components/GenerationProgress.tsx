import type {
  GenerationPreview,
  GenerationResult,
  GenerationRunRead,
} from "@bod/api-client/types.gen";

import {
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  useSchoolClock,
  useTranslation,
} from "@bod/core";

import { analysisCs } from "../../analysis/messages";
import "./progress.css";
import { QualityHistory } from "./QualityHistory";

type Label = {
  [K in keyof typeof analysisCs]: (typeof analysisCs)[K] extends `${string}{{${string}` ? never : K;
}[keyof typeof analysisCs];

export function GenerationDiagnostics({
  run,
  result,
  comparison,
}: {
  run: GenerationRunRead;
  result: GenerationResult;
  comparison?: GenerationPreview | null;
}) {
  const { t, i18n } = useTranslation("timetable");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const clock = useSchoolClock(1000);
  const now = run.finished_at ? Date.parse(run.finished_at) : (clock?.now ?? Date.now());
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
      {result.search_statistics && (
        <DetailSection title={t("generator.searchStatistics")}>
          <p>{t("generator.searchStatisticsHint")}</p>
          <DetailList
            items={[
              {
                key: "objective",
                label: t("generator.searchObjective"),
                value: number.format(result.search_statistics.objective),
              },
              {
                key: "bound",
                label: t("generator.searchBound"),
                value: number.format(result.search_statistics.best_bound),
              },
              {
                key: "gap",
                label: t("generator.searchGap"),
                value: new Intl.NumberFormat(i18n.resolvedLanguage, {
                  style: "percent",
                  maximumFractionDigits: 2,
                }).format(result.search_statistics.relative_gap),
              },
            ]}
          />
        </DetailSection>
      )}
      {!result.progress_tracking_started_at && <p>{t("generator.progressUnavailable")}</p>}
      <QualityHistory run={run} result={result} now={now} />
      {comparison && (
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

export function GenerationProgress({
  run,
  result,
}: {
  run: GenerationRunRead;
  result?: GenerationResult | null;
}) {
  const { t } = useTranslation("timetable");
  const clock = useSchoolClock(1000);
  const now = run.finished_at ? Date.parse(run.finished_at) : (clock?.now ?? Date.now());
  const active = run.status === "running" || run.status === "queued";
  const duration = (start: string) => {
    const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
    return seconds < 60
      ? t("generator.elapsedSeconds", { count: seconds })
      : t("generator.elapsedValue", {
          hours: Math.floor(seconds / 3600),
          minutes: Math.floor(seconds / 60) % 60,
        });
  };
  const phase = run.status === "queued" ? "queued" : (run.search_progress?.phase ?? "unknown");
  return (
    <div className="ui-stack">
      <DetailList
        items={[
          ...(active
            ? [
                {
                  key: "phase",
                  label: t("generator.currentPhase"),
                  value: t(`generator.phase.${phase}`),
                },
              ]
            : []),
          ...(run.started_at
            ? [{ key: "elapsed", label: t("generator.elapsed"), value: duration(run.started_at) }]
            : []),
          ...(result?.placed_periods != null && result.required_periods != null
            ? [
                {
                  key: "placed",
                  label: t("generator.placedLabel"),
                  value: t("generator.placedValue", {
                    placed: result.placed_periods,
                    required: result.required_periods,
                  }),
                },
              ]
            : []),
          ...(result?.last_improvement_at
            ? [
                {
                  key: "improved",
                  label: t("generator.sinceImprovement"),
                  value: duration(result.last_improvement_at),
                },
              ]
            : []),
        ]}
      />
      {active && result?.complete && <p>{t("generator.coverageCompleteHint")}</p>}
    </div>
  );
}
