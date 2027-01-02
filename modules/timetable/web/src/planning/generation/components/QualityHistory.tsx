import type { GenerationQualityPoint } from "@bod/api-client/types.gen";

import { PlotRange, SupportingText, schoolTimeZone, useTranslation, ValueText } from "@bod/core";
import { useState } from "react";

export function QualityHistory({
  points,
  active,
}: {
  points: GenerationQualityPoint[];
  active: boolean;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [selection, select] = useState<string>();
  const first = points[0],
    last = points.at(-1);
  if (!first || !last) return null;
  const format = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  // A single attempt can record several improvements with the same timestamp.
  const occurrences = new Map<string, number>();
  const keys = points.map((point) => {
    const key = `${point.attempt}:${point.recorded_at}:${point.soft_penalty}`;
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    return `${key}:${occurrence}`;
  });
  const selected = selection === undefined ? -1 : keys.indexOf(selection);
  const index = selected < 0 ? points.length - 1 : selected;
  const current = points[index] ?? last;
  const time = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    timeZone: schoolTimeZone(),
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(Date.parse(current.recorded_at));
  const position = t("generator.pointPosition", { index: index + 1, count: points.length });
  const improved = first.soft_penalty > last.soft_penalty && first.soft_penalty > 0;
  const gain = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(first.soft_penalty > 0 ? 1 - last.soft_penalty / first.soft_penalty : 0);
  // nekolik zmen muze vzniknout v jedine sekunde, proto pouzivame poradi
  const scores = points.map((point) => point.soft_penalty);
  const high = Math.max(...scores),
    low = Math.min(...scores);
  const x = (i: number) => (100 * i) / Math.max(1, points.length - 1);
  const y = (score: number) => 10 + (80 * (high - score)) / (high - low || 1);
  const line = scores.map((score, i) => `${x(i)},${y(score)}`).join(" ");
  return (
    <figure className="generation-quality-history">
      <figcaption>
        <strong>{t("generator.penaltyTrend")}</strong>
        {improved && <ValueText tone="success">{t("generator.gain", { percent: gain })}</ValueText>}
      </figcaption>
      {high === low ? (
        <>
          <strong className="generation-score">{format.format(last.soft_penalty)}</strong>
          <SupportingText>
            {t(active ? "generator.awaitingGain" : "generator.unchanged")}
          </SupportingText>
        </>
      ) : (
        <>
          <div className="generation-quality-plot">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M0 10H100 M0 50H100 M0 90H100"
                stroke="var(--color-border)"
                vectorEffect="non-scaling-stroke"
              />
              <polygon points={`0,100 ${line} 100,100`} fill="currentColor" opacity="0.08" />
              <polyline
                points={line}
                fill="none"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {points.map(
              (point, i) =>
                (points.length <= 24 || index === i) && (
                  <span
                    key={keys[i]}
                    data-selected={index === i || undefined}
                    style={{ left: `${x(i)}%`, top: `${y(point.soft_penalty)}%` }}
                  />
                ),
            )}
            <PlotRange
              min={0}
              max={points.length - 1}
              value={index}
              aria-label={t("generator.trendTitle")}
              aria-valuetext={`${position}, ${time}, ${t("generator.penalty", { value: current.soft_penalty })}`}
              onChange={(event) => select(keys[event.currentTarget.valueAsNumber])}
              onBlur={() => select(undefined)}
            />
          </div>
          <div className="generation-quality-axis">
            <span>{[t("generator.firstPoint"), format.format(first.soft_penalty)].join(", ")}</span>
            <strong>
              {[
                selected < 0 ? t("generator.latestPoint") : position,
                format.format(current.soft_penalty),
                time,
              ].join(", ")}
            </strong>
          </div>
          <SupportingText>{t("generator.lowerBetter")}</SupportingText>
        </>
      )}
    </figure>
  );
}
