import type { GenerationResult, GenerationRunRead } from "@bod/api-client/types.gen";

import { DateText, DetailSection, useTranslation } from "@bod/core";
import { useId } from "react";

export function QualityHistory({
  run,
  result,
  now,
}: {
  run: GenerationRunRead;
  result: GenerationResult;
  now: number;
}) {
  const { t, i18n } = useTranslation("timetable");
  const titleId = useId();
  const history = (result.quality_history ?? []).filter((point) => point.attempt === run.attempt);
  const latest = history.at(-1);
  // ruzne urovne uplnosti nebo prideleni uceben nemaji srovnatelne skore
  const points = history.filter(
    (point) =>
      point.complete === latest?.complete &&
      point.missing_rooms === latest?.missing_rooms &&
      point.required_periods === latest?.required_periods &&
      point.placed_periods === latest?.placed_periods,
  );
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const startsAt = Date.parse(first.recorded_at);
  const endsAt = Math.max(startsAt + 1000, now, Date.parse(last.recorded_at));
  const high = Math.max(...points.map((point) => point.soft_penalty));
  const low = Math.min(...points.map((point) => point.soft_penalty));
  const x = (instant: string) => 4 + ((Date.parse(instant) - startsAt) / (endsAt - startsAt)) * 632;
  const y = (score: number) => (high === low ? 80 : 12 + ((high - score) / (high - low)) * 136);
  const path = [
    `M ${x(first.recorded_at)} ${y(first.soft_penalty)}`,
    ...points.slice(1).map((point) => `H ${x(point.recorded_at)} V ${y(point.soft_penalty)}`),
    "H 636",
  ].join(" ");
  return (
    <DetailSection title={t("generator.qualityHistory")}>
      <figure className="generation-quality-history">
        <div className="generation-quality-axis" aria-hidden="true">
          <span>{t("generator.historyInitial", { score: number.format(first.soft_penalty) })}</span>
          <span>{t("generator.historyBest", { score: number.format(last.soft_penalty) })}</span>
        </div>
        <svg viewBox="0 0 640 160" preserveAspectRatio="none" role="img" aria-labelledby={titleId}>
          <title id={titleId}>
            {t("generator.qualityHistoryDescription", {
              first: number.format(first.soft_penalty),
              last: number.format(last.soft_penalty),
              count: points.length,
            })}
          </title>
          <path
            d={path}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="generation-quality-axis">
          <DateText value={first.recorded_at} includeTime />
          <DateText value={new Date(endsAt).toISOString()} includeTime />
        </div>
        <figcaption>{t("generator.qualityHistoryHint")}</figcaption>
      </figure>
    </DetailSection>
  );
}
