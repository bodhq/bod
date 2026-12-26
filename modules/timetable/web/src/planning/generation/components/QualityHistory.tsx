import type { GenerationQualityPoint } from "@bod/api-client/types.gen";

import {
  Stack,
  schoolDay,
  schoolTimeZone,
  Tooltip,
  useSchoolClock,
  useTranslation,
  ValueText,
} from "@bod/core";

export function QualityHistory({
  points,
  now,
  active,
}: {
  points: GenerationQualityPoint[];
  now: number;
  active: boolean;
}) {
  const { t } = useTranslation("timetable");
  const first = points[0],
    last = points.at(-1);
  if (!first || !last) return null;
  if (first.soft_penalty <= last.soft_penalty) {
    return (
      <Stack spacing="related">
        <strong>{t("generator.trendTitle")}</strong>
        <p>{t(active ? "generator.awaitingGain" : "generator.unchanged")}</p>
      </Stack>
    );
  }
  return active ? (
    <LiveQualityHistory points={points} />
  ) : (
    <QualityPlot points={points} now={now} />
  );
}

function LiveQualityHistory({ points }: { points: GenerationQualityPoint[] }) {
  const clock = useSchoolClock(5000);
  return <QualityPlot points={points} now={clock?.now ?? 0} />;
}

function QualityPlot({ points, now }: { points: GenerationQualityPoint[]; now: number }) {
  const { t, i18n } = useTranslation("timetable");
  const first = points[0],
    last = points.at(-1);
  if (!first || !last || first.soft_penalty <= last.soft_penalty || first.soft_penalty <= 0)
    return null;
  const percentage = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: "percent",
    maximumSignificantDigits: 3,
  });
  const gain = (score: number) =>
    percentage.format((first.soft_penalty - score) / first.soft_penalty);
  const start = Date.parse(first.recorded_at);
  const end = Math.max(start + 1, now, Date.parse(last.recorded_at));
  const x = (stamp: string) => 4 + (632 * (Date.parse(stamp) - start)) / (end - start);
  const y = (score: number) =>
    90 - (80 * (first.soft_penalty - score)) / (first.soft_penalty - last.soft_penalty);
  const path = [
    "M 4 90",
    ...points.slice(1).map((point) => `H ${x(point.recorded_at)} V ${y(point.soft_penalty)}`),
    "H 636",
  ].join(" ");
  const formatTime = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    timeZone: schoolTimeZone(),
    ...(schoolDay(first.recorded_at) === schoolDay(new Date(end).toISOString())
      ? { second: "2-digit" }
      : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  });
  const summary = t("generator.gain", { percent: gain(last.soft_penalty) });

  return (
    <figure className="generation-quality-history">
      <figcaption>
        <strong>{t("generator.trendTitle")}</strong>
        <ValueText tone="success">{summary}</ValueText>
      </figcaption>
      <div className="generation-quality-plot">
        <div className="generation-quality-scale" aria-hidden="true">
          <span>{gain(last.soft_penalty)}</span>
          <span>{percentage.format(0)}</span>
        </div>
        <Tooltip label={summary}>
          <svg viewBox="0 0 640 100" preserveAspectRatio="none" role="img" aria-label={summary}>
            <path
              d="M4 10H636 M4 50H636 M4 90H636"
              stroke="var(--theme-border-subtle)"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </Tooltip>
        <div className="generation-quality-axis">
          <span>{formatTime.format(start)}</span>
          <span>{formatTime.format(end)}</span>
        </div>
      </div>
    </figure>
  );
}
