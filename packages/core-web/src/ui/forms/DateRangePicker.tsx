import type { DateRange } from "@daypicker/react";
import type { FieldProps } from "./Field";

import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel, monday, today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePickerField } from "./DatePickerField";
import { calendarDate, calendarRangeLabel, calendarValue } from "./date-values";

export interface DateRangeValue {
  from: string;
  to: string;
}

export function DateRangePicker({
  value,
  onChange,
  label,
  min,
  max,
  presets = false,
  allowOpenEnd = false,
  ...field
}: FieldProps & {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  disabled?: boolean;
  min?: string;
  max?: string;
  presets?: boolean;
  allowOpenEnd?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<DateRange | undefined>();
  const [openEnded, setOpenEnded] = useState(false);
  const [month, setMonth] = useState(
    () => calendarDate(value.from) ?? calendarDate(today()) ?? new Date(),
  );
  const minDate = calendarDate(min);
  const maxDate = calendarDate(max);
  const stage = (range: DateRange | undefined) => {
    setDraft(range);
    setOpenEnded(false);
  };
  const current = today();
  const monthStart = `${current.slice(0, 7)}-01`;
  const nextMonth = new Date(Number(current.slice(0, 4)), Number(current.slice(5, 7)), 1);
  const shortcuts = [
    { label: t("time.today"), from: current, to: current },
    { label: t("date.thisWeek"), from: monday(current), to: addDays(monday(current), 6) },
    { label: t("date.thisMonth"), from: monthStart, to: addDays(calendarValue(nextMonth), -1) },
  ];
  const title = label ?? t("date.range");
  const formatRange = (from?: Date, to?: Date) =>
    from && to
      ? calendarRangeLabel(from, to, i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ")
      : from && allowOpenEnd
        ? t("date.fromOnward", { date: dateLabel(calendarValue(from)) })
        : t("date.chooseRange");
  const summary = formatRange(calendarDate(value.from), calendarDate(value.to));
  const ready = !!draft?.from && (!!draft.to || openEnded);
  return (
    <DatePickerField
      {...field}
      label={title}
      title={title}
      applyLabel={t("date.applyRange")}
      summary={summary}
      onOpen={() => {
        setDraft({ from: calendarDate(value.from), to: calendarDate(value.to) });
        setOpenEnded(allowOpenEnd && !!value.from && !value.to);
        const initial = calendarDate(value.from) ?? calendarDate(today()) ?? new Date();
        setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
      }}
      onApply={
        ready
          ? () => {
              if (!draft?.from) return;
              onChange({
                from: calendarValue(draft.from),
                to: openEnded ? "" : draft.to ? calendarValue(draft.to) : "",
              });
            }
          : undefined
      }
    >
      <p className="ui-date-range-hint" role="status">
        {ready
          ? t("date.selection", {
              value: formatRange(draft?.from, openEnded ? undefined : draft?.to),
            })
          : draft?.from
            ? t("date.chooseEnd", { date: dateLabel(calendarValue(draft.from)) })
            : t("date.chooseStart")}
      </p>
      {presets && (
        <div className="ui-date-range-presets">
          {shortcuts.map((range) => (
            <NavigationButton
              key={range.label}
              size="default"
              aria-label={range.label}
              disabled={(!!min && range.to < min) || (!!max && range.from > max)}
              onClick={() => {
                const from = calendarDate(min && range.from < min ? min : range.from);
                stage({ from, to: calendarDate(max && range.to > max ? max : range.to) });
                if (from) setMonth(new Date(from.getFullYear(), from.getMonth(), 1));
              }}
            >
              {range.label}
            </NavigationButton>
          ))}
        </div>
      )}
      <Calendar
        mode="range"
        resetOnSelect
        selected={draft}
        onSelect={stage}
        month={month}
        onMonthChange={setMonth}
        minDate={minDate}
        maxDate={maxDate}
        disabled={[
          ...(minDate ? [{ before: minDate }] : []),
          ...(maxDate ? [{ after: maxDate }] : []),
        ]}
      />
      {allowOpenEnd && (
        <div className="ui-date-range-presets">
          <NavigationButton
            size="default"
            aria-label={t("date.noEnd")}
            aria-pressed={openEnded}
            disabled={!draft?.from}
            onClick={() => {
              setOpenEnded(true);
              setDraft((previous) => ({ from: previous?.from, to: undefined }));
            }}
          >
            {t("date.noEnd")}
          </NavigationButton>
        </div>
      )}
    </DatePickerField>
  );
}
