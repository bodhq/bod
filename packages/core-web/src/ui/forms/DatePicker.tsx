import type { FieldProps } from "./Field";

import { useState } from "react";

import { formatLocale, useTranslation } from "../../i18n/runtime";
import { addDays, monday, today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePickerField } from "./DatePickerField";
import {
  type CalendarSelection,
  calendarDate,
  calendarValue,
  dateSelectionLabel,
  selectionValue,
} from "./date-values";

// pro jediny den bez casu, pro obdobi pouzij DateRangePicker.
export function DatePicker({
  value,
  onChange,
  min,
  max,
  required,
  label,
  selection = "day",
  showWeekday = false,
  navigation = false,
  todayShortcut,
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
  selection?: CalendarSelection;
  // v navigaci zvoleny den nebo tyden ihned otevre pohled, ve formulari vyzaduje potvrzeni
  navigation?: boolean;
  todayShortcut?: string;
  // pro denni navigaci, kde chybi samostatny popisek dne
  showWeekday?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = formatLocale(i18n.language);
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
  const instant = navigation && selection !== "month";
  const labelProps = value
    ? dateSelectionLabel(value, selection, locale, showWeekday)
    : {
        summary:
          fallback?.toLocaleDateString(locale, { month: "long", year: "numeric" }) ??
          t("date.chooseDay"),
      };
  return (
    <DatePickerField
      {...field}
      label={label}
      title={title}
      {...labelProps}
      hideFooter={instant}
      onOpen={() => {
        const initial = calendarDate(value);
        setDraft(initial);
        setCleared(false);
        const visible = initial ?? fallback ?? calendarDate(today()) ?? new Date();
        setMonth(new Date(visible.getFullYear(), visible.getMonth(), 1));
      }}
      onApply={
        draft || cleared ? () => onChange(draft ? selectionValue(draft, selection) : "") : undefined
      }
    >
      {(close) => (
        <>
          <Calendar
            mode="single"
            selected={draft}
            onSelect={(next: Date | undefined) => {
              if (instant && next) {
                onChange(selectionValue(next, selection));
                close();
                return;
              }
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
            required={instant || required}
            selectWeek={selection === "week"}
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
              aria-keyshortcuts={todayShortcut}
              disabled={(!!min && today() < min) || (!!max && today() > max)}
              onClick={() => {
                if (instant) {
                  onChange(today());
                  close();
                  return;
                }
                setCleared(false);
                const current = calendarDate(today());
                setDraft(current);
                if (current) setMonth(new Date(current.getFullYear(), current.getMonth(), 1));
              }}
            >
              {t("time.today")}
            </NavigationButton>
            {!instant && !required && (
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
        </>
      )}
    </DatePickerField>
  );
}
