import type { TimetableMetric } from "@bod/api-client/types.gen";
import type { useTimetableAnalysis } from "../hooks/useTimetableAnalysis";

import {
  DataTable,
  DetailList,
  NavigationButton,
  ProgressMeter,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ArrowRight } from "lucide-react";

type Model = ReturnType<typeof useTimetableAnalysis>;
export function AnalysisSummary({
  model,
  metrics,
  format,
  onSources,
}: {
  model: Model;
  metrics: TimetableMetric[];
  format: (metric: TimetableMetric) => string;
  onSources: (metric: TimetableMetric) => void;
}) {
  const { t } = useTranslation("timetable");
  const byCode = new Map(metrics.map((item) => [item.code, item]));
  const value = (metric?: TimetableMetric) =>
    !metric ? (
      t("analysis.unknown")
    ) : (
      <span>
        {format(metric)}
        {metric.status !== "verified" && (
          <>
            {" "}
            <ValueText tone="warning">
              {t(
                metric.status === "not_evaluated"
                  ? "analysis.not_evaluated"
                  : "analysis.incompleteMetric",
              )}
            </ValueText>
          </>
        )}
      </span>
    );
  const groups = (["student", "teacher"] as const).filter((kind) =>
    metrics.some((metric) => metric.code.startsWith(`${kind}_`)),
  );
  const totals = (["actual_lessons", "affected_students"] as const).flatMap((code) => {
    const metric = byCode.get(code);
    if (!metric) return [];
    return [
      {
        key: code,
        label: t(`analysis.${code}`),
        value: (
          <div className="flex items-center flex-wrap gap-2">
            {value(metric)}
            {metric.sources?.some((source) => !!source.entry_ids?.length) && (
              <NavigationButton
                size="default"
                aria-label={t("analysis.openSources")}
                onClick={() => onSources(metric)}
              >
                {t("analysis.openSources")}
                <ArrowRight size={16} />
              </NavigationButton>
            )}
          </div>
        ),
      },
    ];
  });
  return (
    <>
      {groups.length > 0 && (
        <>
          <DataTable
            label={t("analysis.summary")}
            rows={groups.map((kind) => ({ kind }))}
            getKey={(row) => row.kind}
            columns={[
              {
                key: "kind",
                label: t("analysis.audience"),
                render: ({ kind }) => (
                  <strong>
                    {t(kind === "teacher" ? "analysis.teachers" : "analysis.students")}
                  </strong>
                ),
              },
              {
                key: "gaps",
                label: t("analysis.gaps"),
                render: ({ kind }) => value(byCode.get(`${kind}_gap_periods`)),
              },
              {
                key: "days",
                label: t("board.daysWithGaps"),
                render: ({ kind }) => value(byCode.get(`${kind}_days_with_gaps`)),
              },
              {
                key: "span",
                label: t("board.longest"),
                render: ({ kind }) => value(byCode.get(`${kind}_max_day_span`)),
              },
            ]}
            actions={({ kind }) =>
              model.entity === "room" ||
              (model.entity !== "school" && model.metricEntity !== kind) ? null : (
                <NavigationButton
                  size="default"
                  onClick={() => {
                    model.setAudience(kind);
                    model.setMetricView(
                      (byCode.get(`${kind}_gap_periods`)?.value ?? 0) > 0 ? "gaps" : "day_span",
                    );
                  }}
                >
                  {t("board.details")}
                </NavigationButton>
              )
            }
          />
          <p className="text-sm">{t("analysis.summaryHint")}</p>
        </>
      )}
      {totals.length > 0 && <DetailList items={totals} />}
    </>
  );
}

export function MetricMeter({ metric }: { metric: TimetableMetric }) {
  const { t } = useTranslation("timetable");
  if (metric.status !== "verified" || metric.value == null || metric.value < 0) return null;
  if (metric.code === "room_utilization" && metric.value <= 1)
    return <ProgressMeter label={t("analysis.room_utilization")} value={metric.value} max={1} />;
  if (
    metric.code !== "cycle_workload_coverage" ||
    metric.denominator == null ||
    metric.denominator <= 0
  )
    return null;
  return (
    <div className="ui-stack gap-1">
      <ProgressMeter
        label={t("board.groupCoverage")}
        value={metric.value}
        max={metric.denominator}
      />
      {metric.value !== metric.denominator && (
        <ValueText tone="warning">
          {t(metric.value > metric.denominator ? "studio.excess" : "studio.remaining", {
            count: Math.abs(metric.value - metric.denominator),
          })}
        </ValueText>
      )}
    </div>
  );
}
