import { useTranslation } from "../../i18n/runtime";
import { useSchoolConfiguration } from "../../system/runtime";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { dateLabel } from "../school";

// pro lokalizovane datum v textu, pro zadavani pouzij DatePicker.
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
  useSchoolConfiguration((state) => state.value?.timezone);
  return (
    <Tooltip
      label={t("copy.labelValue", {
        label: label ?? t("date.label"),
        value: dateLabel(value, value.length !== 10),
      })}
    >
      <time dateTime={value}>
        {includeTime ? dateLabel(value, true) : dateLabel(value).replaceAll(" ", "\u00a0")}
      </time>
    </Tooltip>
  );
}
