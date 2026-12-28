import { useTranslation } from "../../i18n/runtime";
import { useSchoolConfiguration } from "../../system/runtime";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { dateLabel, schoolDay, timeLabel } from "../school";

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

// pro casove intervaly ve skolnim pasmu. konec celodenni akce uz do akce nepatri.
export function IntervalText({
  start,
  end,
  allDayLabel,
}: {
  start: string;
  end: string;
  allDayLabel?: string;
}) {
  useSchoolConfiguration((state) => state.value?.timezone);
  const first = schoolDay(start);
  const last = schoolDay(allDayLabel ? new Date(Date.parse(end) - 1).toISOString() : end);
  const multiple = first !== last;
  if (multiple && !allDayLabel)
    return (
      <span>
        <DateText value={start} includeTime />
        {" – "}
        <DateText value={end} includeTime />
      </span>
    );
  return (
    <span>
      <DateText value={first} />
      {multiple && (
        <>
          {" – "}
          <DateText value={last} />
        </>
      )}
      {" · "}
      {allDayLabel ?? `${timeLabel(start)}–${timeLabel(end)}`}
    </span>
  );
}
