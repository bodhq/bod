import type { DateRange } from "@daypicker/react";
import type { FieldProps } from "./Field";

import { useState } from "react";

import { formatLocale, useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel, monday, today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePickerField } from "./DatePickerField";
import { calendarDate, calendarRangeLabel, calendarValue, compactRangeLabel } from "./date-values";
import { SelectionButton } from "./SelectionButton";

export interface DateRangeValue {
  from: string;
  to: string;
}

// pro zacatek a konec ve dnech, pro presne okamziky pouzij DateTimeRangePicker.
export function DateRangePicker({
  value,
  onChange,
  label,
  "aria-label": ariaLabel,
  min,
  max,
  initialMonth,
  maxDays,
  presets = false,
  allowOpenEnd = false,
  allowOpenStart = false,
  fixedStart = false,
  required,
  ...field
}: FieldProps & {
  reserveErrors?: readonly string[];
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  disabled?: boolean;
  min?: string;
  max?: string;
  initialMonth?: string;
  maxDays?: number;
  presets?: boolean | readonly (DateRangeValue & { label: string })[];
  allowOpenEnd?: boolean;
  allowOpenStart?: boolean;
  fixedStart?: boolean;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<DateRange | undefined>();
  const [openSide, setOpenSide] = useState<"from" | "to" | null>(null);
  const [month, setMonth] = useState(
    () => calendarDate(value.from) ?? calendarDate(today()) ?? new Date(),
  );
  const minDate = calendarDate(fixedStart ? value.from : min);
  const maxDate = calendarDate(max);
  const stage = (range: DateRange | undefined) => {
    setDraft(range);
    setOpenSide(null);
  };
  const current = today();
  const monthStart = `${current.slice(0, 7)}-01`;
  const nextMonth = new Date(Number(current.slice(0, 4)), Number(current.slice(5, 7)), 1);
  const shortcuts =
    typeof presets === "boolean"
      ? [
          { label: t("time.today"), from: current, to: current },
          { label: t("date.thisWeek"), from: monday(current), to: addDays(monday(current), 6) },
          {
            label: t("date.thisMonth"),
            from: monthStart,
            to: addDays(calendarValue(nextMonth), -1),
          },
        ]
      : presets;
  const title = label ?? ariaLabel ?? t("date.range");
  const formatRange = (from?: Date, to?: Date) =>
    from && to
      ? calendarRangeLabel(from, to, formatLocale(i18n.language))
      : from && allowOpenEnd
        ? t("date.fromOnward", { date: dateLabel(calendarValue(from)) })
        : to && allowOpenStart
          ? t("date.until", { date: dateLabel(calendarValue(to)) })
          : t("date.chooseRange");
  const summary = formatRange(calendarDate(value.from), calendarDate(value.to));
  const from = openSide === "from" ? undefined : draft?.from;
  const to = openSide === "from" ? draft?.from : draft?.to;
  const withinBounds = (day: Date) => (!minDate || day >= minDate) && (!maxDate || day <= maxDate);
  // limit delky se pocita od prvniho kliknuti, nikoli od drive ulozeneho obdobi
  const anchor = draft?.from && calendarValue(draft.from);
  const firstDay = maxDays && anchor ? calendarDate(addDays(anchor, 1 - maxDays)) : undefined;
  const lastDay = maxDays && anchor ? calendarDate(addDays(anchor, maxDays - 1)) : undefined;
  const ready =
    !!draft?.from &&
    withinBounds(draft.from) &&
    (openSide !== null ||
      (!!draft.to &&
        withinBounds(draft.to) &&
        draft.to >= draft.from &&
        (!lastDay || draft.to <= lastDay)));
  function toggleOpen(side: "from" | "to") {
    setOpenSide(openSide === side ? null : side);
    setDraft({ from: side === "from" ? (draft?.to ?? draft?.from) : draft?.from });
  }
  const complete = (value.from || allowOpenStart) && (value.to || allowOpenEnd);
  return (
    <DatePickerField
      {...field}
      label={ariaLabel ? label : title}
      title={title}
      applyLabel={t("date.applyRange")}
      summary={summary}
      compactSummary={value.from && value.to ? compactRangeLabel(summary) : undefined}
      requiredValue={required ? (complete ? value.from || value.to : "") : undefined}
      onClear={
        required === false && !fixedStart && (value.from || value.to)
          ? () => onChange({ from: "", to: "" })
          : undefined
      }
      onOpen={() => {
        const from = calendarDate(value.from);
        const to = calendarDate(value.to);
        const preferred = initialMonth ? calendarDate(`${initialMonth}-01`) : undefined;
        const initial =
          from ??
          to ??
          (preferred && maxDate && preferred > maxDate
            ? maxDate
            : preferred && minDate && preferred < minDate
              ? minDate
              : preferred) ??
          minDate ??
          calendarDate(today()) ??
          new Date();
        if (allowOpenStart && to && !from) {
          setDraft({ from: to });
          setOpenSide("from");
        } else {
          setDraft({ from, to });
          setOpenSide(allowOpenEnd && from && !to ? "to" : null);
        }
        setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
      }}
      onApply={
        ready
          ? () => {
              onChange({ from: from ? calendarValue(from) : "", to: to ? calendarValue(to) : "" });
            }
          : undefined
      }
    >
      <p className="ui-date-range-hint" role="status">
        {fixedStart && minDate && !to
          ? t("date.fixedStart", { date: dateLabel(calendarValue(minDate)) })
          : ready
            ? t("date.selection", {
                value: formatRange(from, to),
              })
            : draft?.from
              ? t("date.chooseEnd", {
                  date: dateLabel(calendarValue(draft.from)),
                })
              : t("date.chooseStart")}
      </p>
      <Calendar
        mode="range"
        required
        resetOnSelect
        selected={draft}
        onSelect={(range, day) => {
          if (fixedStart) stage({ from: minDate, to: day });
          else stage(range);
        }}
        month={month}
        onMonthChange={setMonth}
        minDate={minDate}
        maxDate={maxDate}
        disabled={[
          ...(minDate ? [{ before: minDate }] : []),
          ...(maxDate ? [{ after: maxDate }] : []),
          ...(firstDay && lastDay && !draft?.to ? [{ before: firstDay }, { after: lastDay }] : []),
        ]}
      />
      {presets && !fixedStart && (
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
      {(allowOpenEnd || allowOpenStart) && (
        <div className="ui-date-range-presets">
          {allowOpenStart && (
            <SelectionButton
              selected={openSide === "from"}
              disabled={!draft?.from}
              onClick={() => toggleOpen("from")}
            >
              {t("date.noStart")}
            </SelectionButton>
          )}
          {allowOpenEnd && (
            <SelectionButton
              selected={openSide === "to"}
              disabled={!draft?.from}
              onClick={() => toggleOpen("to")}
            >
              {t("date.noEnd")}
            </SelectionButton>
          )}
        </div>
      )}
    </DatePickerField>
  );
}
