import { ProgressMeter, useTranslation } from "@bod/core";

export function SignedProgress({ signed, total }: { signed: number; total: number }) {
  const { t } = useTranslation("overview");
  const label = t("day.signedCount", { count: signed, total });
  return (
    <div className="overview-progress">
      <span className="overview-note">{label}</span>
      <ProgressMeter label={label} value={signed} max={total} />
    </div>
  );
}
