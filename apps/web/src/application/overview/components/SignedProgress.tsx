import { ProgressMeter, useTranslation } from "@bod/core";

import { Ring } from "../widgets/Distribution";

// pro pocet podpisu vuci celku, nezamenuj s poctem precteni.
export function SignedProgress({
  signed,
  total,
  period,
}: {
  signed: number;
  total: number;
  period: "day" | "month";
}) {
  const { t } = useTranslation("overview");
  const label = t(period === "day" ? "day.signedCount" : "tasks.signedCount", {
    count: signed,
    total,
  });
  if (period === "month" && total > 0) {
    const share = Math.min(100, Math.max(0, (100 * signed) / total));
    return (
      <div className="overview-progress">
        <div className="overview-ring-wrap overview-signed" aria-hidden="true">
          <Ring parts={[{ key: "signed", share, color: "var(--color-primary)" }]} />
          <strong>{Math.floor(share)} %</strong>
        </div>
        <span className="overview-note">{label}</span>
      </div>
    );
  }
  return (
    <div className="overview-progress">
      <span className="overview-note">{label}</span>
      <ProgressMeter label={label} value={signed} max={total} />
    </div>
  );
}
