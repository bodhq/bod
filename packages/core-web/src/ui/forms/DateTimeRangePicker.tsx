import type { DateRange } from "@daypicker/react";
import type { DateRangeValue } from "./DateRangePicker";
import type { FieldProps } from "./Field";

import { useState } from "react";

import { formatLocale, useTranslation } from "../../i18n/runtime";
import { dateLabel, schoolInstant, schoolTimeZone, today } from "../../time/school";
import { Calendar } from "./Calendar";
import { ClockInputs, clockValue, readClock } from "./ClockFields";
import { DatePickerField } from "./DatePickerField";
import { calendarDate, calendarRangeLabel, calendarValue } from "./date-values";

interface RangeProps extends FieldProps {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  disabled?: boolean;
  required?: boolean;
}

interface DateTimeRangeProps extends RangeProps {
  singleDay?: boolean;
  endForStart?: (start: string) => string;
}

// pro dvojici casu bez data, pro jeden cas pouzij TimePicker.
export function TimeRangePicker(props: RangeProps) {
  return <ClockRangePicker {...props} timeOnly />;
}

// pro interval vcetne dat a casu, celodennimu rozsahu staci DateRangePicker.
export function DateTimeRangePicker(props: DateTimeRangeProps) {
  return <ClockRangePicker {...props} />;
}

function ClockRangePicker({
  value,
  onChange,
  label,
  required,
  timeOnly,
  singleDay,
  endForStart,
  ...field
}: DateTimeRangeProps & { timeOnly?: boolean }) {
  const { t, i18n } = useTranslation();
  const title = label ?? t(timeOnly ? "date.timeRange" : "date.dateTimeRange");
  const time = (input: string) => (timeOnly ? input.slice(0, 5) : input.slice(11, 16));
  const startDay = value.from.slice(0, 10);
  const endDay = value.to.slice(0, 10);
  const [month, setMonth] = useState(() => new Date());
  const [days, setDays] = useState<DateRange>();
  const [start, setStart] = useState(() => readClock(time(value.from)));
  const [end, setEnd] = useState(() => readClock(time(value.to)));
  const [followStart, setFollowStart] = useState(false);

  const first = days?.from && calendarValue(days.from);
  const last = days?.to ? calendarValue(days.to) : first;
  const combine = (date: string | undefined, clock: string) =>
    timeOnly ? clock : date && clock ? `${date}T${clock}` : "";
  const from = combine(first, clockValue(start));
  const suggested = followStart && from ? endForStart?.(from) : "";
  const endClock = suggested ? readClock(time(suggested)) : end;
  const to = suggested || combine(last, clockValue(endClock));
  const finalDay = suggested ? calendarDate(suggested.slice(0, 10)) : days?.to;
  const dateSummary = calendarRangeLabel(
    days?.from,
    finalDay ?? days?.from,
    formatLocale(i18n.language),
  );

  function validate() {
    if (!clockValue(start) || !clockValue(endClock)) return t("date.invalidTime");
    if (!from || !to) return "";
    try {
      const valid = timeOnly ? from < to : schoolInstant(from) < schoolInstant(to);
      return valid ? "" : t("date.invalidOrder");
    } catch (reason) {
      return reason instanceof Error ? reason.message : t("date.invalidTime");
    }
  }
  const error = validate();
  const complete = value.from && value.to;
  const times = `${time(value.from)} – ${time(value.to)}`;
  const dateTime = (date: string, value: string) =>
    `${dateLabel(date)} ${time(value)}`.replaceAll(" ", "\u00a0");
  const summary = !complete
    ? t(timeOnly ? "date.chooseTime" : "date.chooseDateTimeRange")
    : timeOnly
      ? times
      : startDay === endDay
        ? `${dateLabel(startDay)} ${times}`
        : `${dateTime(startDay, value.from)} – ${dateTime(endDay, value.to)}`;

  return (
    <DatePickerField
      {...field}
      label={title}
      title={title}
      summary={summary}
      timeOnly={timeOnly}
      step="range"
      requiredValue={required ? complete : undefined}
      onClear={
        !required && (value.from || value.to) ? () => onChange({ from: "", to: "" }) : undefined
      }
      onOpen={() => {
        const initial = calendarDate(startDay);
        setDays({ from: initial, to: calendarDate(endDay) });
        setMonth(initial ?? calendarDate(today()) ?? new Date());
        setStart(readClock(time(value.from)));
        const initialEnd = value.to || endForStart?.(value.from || `${today()}T08:00`);
        setEnd(readClock((initialEnd && time(initialEnd)) || "09:00"));
        setFollowStart(!!endForStart);
      }}
      applyLabel={t(timeOnly ? "date.applyTime" : "date.applyDateTime")}
      onApply={from && to && !error ? () => onChange({ from, to }) : undefined}
    >
      {!timeOnly && (
        <>
          <p className="ui-date-range-hint" role="status">
            {dateSummary || t(singleDay ? "date.chooseDay" : "date.chooseDayOrRange")}
          </p>
          {singleDay ? (
            <Calendar
              mode="single"
              required
              selected={days?.from}
              month={month}
              onMonthChange={setMonth}
              onSelect={(day) => setDays({ from: day, to: day })}
            />
          ) : (
            <Calendar
              mode="range"
              required
              resetOnSelect
              selected={days}
              month={month}
              onMonthChange={setMonth}
              onSelect={(range) => {
                if (range?.to && followStart) {
                  setEnd(endClock);
                  setFollowStart(false);
                }
                setDays(range);
              }}
            />
          )}
        </>
      )}
      <div className="ui-clock-range">
        <fieldset>
          <legend>{t("date.start")}</legend>
          <ClockInputs clock={start} onChange={setStart} />
        </fieldset>
        <fieldset>
          <legend>{t("date.end")}</legend>
          <ClockInputs
            clock={endClock}
            onChange={(clock) => {
              if (suggested && days?.from && finalDay && suggested.slice(0, 10) !== first)
                setDays({ from: days.from, to: finalDay });
              setFollowStart(false);
              setEnd(clock);
            }}
          />
        </fieldset>
      </div>
      <p className="ui-date-range-hint">{t("date.clockTime", { timezone: schoolTimeZone() })}</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </DatePickerField>
  );
}
