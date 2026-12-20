import { useMemo } from "react";

import { formatLocale } from "../../i18n/languages";
import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";

type DayOption = { value: string; label: string; weekday: string; date?: string };

export function DayStrip({
  label,
  value,
  days,
  onChange,
}: {
  label: string;
  value: string;
  days: readonly DayOption[];
  onChange: (day: string) => void;
}) {
  const { i18n } = useTranslation();
  const locale = formatLocale(i18n.language);
  const number = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" }),
    [locale],
  );
  return (
    <ChoiceGroup
      variant="filter"
      className="day-strip"
      label={label}
      value={value}
      onChange={onChange}
      options={days.map((day) => ({
        value: day.value,
        label: day.label,
        content: (
          <span className="day-choice-label">
            <span>{day.weekday}</span>
            {day.date && <span>{number.format(new Date(day.date))}</span>}
          </span>
        ),
      }))}
    />
  );
}
