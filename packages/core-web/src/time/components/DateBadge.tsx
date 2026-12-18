import { useTranslation } from "../../i18n/runtime";
import { Badge } from "../../ui/feedback/Badge";
import { dateLabel } from "../school";
import { DateText } from "./DateText";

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
      title={t("copy.labelValue", {
        label: label ?? t("date.label"),
        value: dateLabel(value, value.length !== 10),
      })}
    >
      <DateText value={value} label={label} />
    </Badge>
  );
}
