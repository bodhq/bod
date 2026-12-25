import { ProgressMeter, useTranslation } from "@bod/core";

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
  return (
    <div className="overview-progress">
      <span className="overview-note">{label}</span>
      <ProgressMeter label={label} value={signed} max={total} />
    </div>
  );
}
