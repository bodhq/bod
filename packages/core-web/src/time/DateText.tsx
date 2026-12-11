import { useTranslation } from "../i18n/runtime";
import { dateLabel } from "./school";

export function DateText({
  value,
  label,
  includeTime = false,
}: {
  value: string;
  label?: string;
  includeTime?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <time
      dateTime={value}
      title={t("copy.labelValue", {
        label: label ?? t("date.label"),
        value: dateLabel(value, value.length !== 10),
      })}
    >
      {dateLabel(value, includeTime)}
    </time>
  );
}
