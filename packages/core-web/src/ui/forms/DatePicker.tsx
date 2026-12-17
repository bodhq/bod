import type { FieldProps } from "./Field";

import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel, monday, today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePickerField } from "./DatePickerField";
import { calendarDate, calendarRangeLabel, calendarValue } from "./date-values";

export function DatePicker({
  value,
  onChange,
  min,
  max,
  required,
  label,
  selection = "day",
  emptyMonth,
  "aria-label": ariaLabel,
  ...field
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  emptyMonth?: string;
  selection?: "day" | "week" | "month";
  className?: string;
  "aria-label"?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ";
  const [draft, setDraft] = useState<Date | undefined>();
  const [month, setMonth] = useState(
    () => calendarDate(value) ?? calendarDate(today()) ?? new Date(),
  );
  const [cleared, setCleared] = useState(false);
  const minDate = calendarDate(min);
  const maxDate = calendarDate(max);
  const title =
    label ??
    ariaLabel ??
    t(selection === "week" ? "date.week" : selection === "month" ? "date.month" : "time.day");
  const selectedWeekStart = draft ? calendarDate(monday(calendarValue(draft))) : undefined;
  const selectedWeekEnd = draft
    ? calendarDate(addDays(monday(calendarValue(draft)), 6))
    : undefined;
  const fallback = emptyMonth ? calendarDate(emptyMonth) : undefined;
  const summary = !value
    ? (fallback?.toLocaleDateString(locale, { month: "long", year: "numeric" }) ??
      t("date.chooseDay"))
    : selection === "week"
      ? calendarRangeLabel(
          calendarDate(monday(value)),
          calendarDate(addDays(monday(value), 6)),
          locale,
        )
      : selection === "month"
        ? (calendarDate(value)?.toLocaleDateString(locale, { month: "long", year: "numeric" }) ??
          "")
        : dateLabel(value);
  return (
    <DatePickerField
      {...field}
      label={label}
      title={title}
      summary={summary}
      onOpen={() => {
        const initial = calendarDate(value);
        setDraft(initial);
        setCleared(false);
        const visible = initial ?? fallback ?? calendarDate(today()) ?? new Date();
        setMonth(new Date(visible.getFullYear(), visible.getMonth(), 1));
      }}
      onApply={
        draft || cleared
          ? () =>
              onChange(
                draft
                  ? selection === "week"
                    ? monday(calendarValue(draft))
                    : selection === "month"
                      ? `${calendarValue(draft).slice(0, 7)}-01`
                      : calendarValue(draft)
                  : "",
              )
          : undefined
      }
    >
      <Calendar
        mode="single"
        selected={draft}
        onSelect={(next: Date | undefined) => {
          setDraft(next);
          setCleared(!next);
        }}
        month={month}
        onMonthChange={(next) => {
          setMonth(next);
          if (selection === "month") setDraft(next);
        }}
        minDate={minDate}
        maxDate={maxDate}
        disabled={[
          ...(minDate ? [{ before: minDate }] : []),
          ...(maxDate ? [{ after: maxDate }] : []),
        ]}
        required={required}
        hideDays={selection === "month"}
        modifiers={
          selection === "week" && selectedWeekStart && selectedWeekEnd
            ? { week: { from: selectedWeekStart, to: selectedWeekEnd } }
            : undefined
        }
        modifiersClassNames={{ week: "ui-calendar-range-middle" }}
      />
      <div className="ui-date-range-presets">
        <NavigationButton
          size="default"
          aria-label={t("time.today")}
          disabled={(!!min && today() < min) || (!!max && today() > max)}
          onClick={() => {
            const current = calendarDate(today());
            setDraft(current);
            if (current) setMonth(new Date(current.getFullYear(), current.getMonth(), 1));
          }}
        >
          {t("time.today")}
        </NavigationButton>
        {!required && (
          <NavigationButton
            size="default"
            aria-label={t("date.clear")}
            onClick={() => {
              setDraft(undefined);
              setCleared(true);
            }}
          >
            {t("date.clear")}
          </NavigationButton>
        )}
      </div>
    </DatePickerField>
  );
}
