import { useMemo } from "react";

import { formatLocale, standaloneLabel } from "../../i18n/languages";
import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";

type DayOption = { value: string; label: string; weekday: string; date?: string };

// pro primy vyber blizkeho dne, pro cely mesic pouzij Calendar.
export function DayStrip({
  label,
  value,
  days,
  stretch = false,
  onChange,
}: {
  label: string;
  value: string;
  days: readonly DayOption[];
  // pro samostatny radek bez dalsich ovladacu
  stretch?: boolean;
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
      stretch={stretch}
      className="day-strip"
      label={label}
      value={value}
      onChange={onChange}
      options={days.map((day) => ({
        value: day.value,
        label: day.label,
        content: (
          <span className="day-choice-label">
            <span>{standaloneLabel(day.weekday, i18n.language)}</span>
            {day.date && <span>{number.format(new Date(day.date))}</span>}
          </span>
        ),
      }))}
    />
  );
}
