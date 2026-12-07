import { useTranslation } from "../i18n/runtime";
import { Badge } from "../ui/feedback/Badge";
import { dateLabel } from "./school";

// kratke datum; kontext a presny cas zustavaji v tooltipu
export function DateBadge({
  value,
  label,
  variant,
}: {
  value: string;
  label?: string;
  variant?: "soft" | "plain";
}) {
  const { t } = useTranslation();
  return (
    <Badge
      kind="date"
      variant={variant}
      title={`${label ?? t("date.label")}: ${dateLabel(value, value.length !== 10)}`}
    >
      <time dateTime={value}>{dateLabel(value)}</time>
    </Badge>
  );
}
