import type { FieldProps } from "./Field";

import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { useMemo, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { dateLabel, schoolInstant, schoolTimeZone, today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { ClockFields, clockValue, readClock } from "./ClockFields";
import { DatePickerField } from "./DatePickerField";
import { calendarDate, calendarValue } from "./date-values";

interface PickerProps extends FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}

// pro jeden termin vcetne casu, pro samotne datum pouzij DatePicker.
export function DateTimePicker(props: PickerProps) {
  return <ClockPicker {...props} timeOnly={false} />;
}

// pro cas bez data, pro cely termin pouzij DateTimePicker.
export function TimePicker(props: PickerProps) {
  return <ClockPicker {...props} timeOnly />;
}

function ClockPicker({
  label,
  value,
  onChange,
  required,
  timeOnly,
  ...field
}: PickerProps & { timeOnly: boolean }) {
  const { t } = useTranslation();
  const [date = "", time = ""] = timeOnly ? ["", value] : value.split("T");
  const [step, setStep] = useState<"calendar" | "clock">(timeOnly ? "clock" : "calendar");
  const [day, setDay] = useState<Date>();
  const [month, setMonth] = useState(() => new Date());
  const [clock, setClock] = useState(() => readClock(time));
  const formatted = clockValue(clock);
  const selectedDate = day && calendarValue(day);
  const candidate = timeOnly
    ? formatted
    : selectedDate && formatted
      ? `${selectedDate}T${formatted}`
      : "";
  const zone = schoolTimeZone();
  const error = useMemo(() => {
    if (step === "calendar") return "";
    if (!formatted) return t("date.invalidTime");
    if (timeOnly || !candidate) return "";
    try {
      schoolInstant(candidate);
      return "";
    } catch (reason) {
      return reason instanceof Error ? reason.message : t("date.invalidTime");
    }
  }, [candidate, formatted, step, t, timeOnly]);
  const summary = timeOnly
    ? time.slice(0, 5) || t("date.chooseTime")
    : calendarDate(date) && time
      ? t("date.dateTimeValue", { date: dateLabel(date), time: time.slice(0, 5) })
      : t("date.chooseDateTime");
  function chooseDay(next: Date) {
    setDay(next);
    setMonth(next);
    setStep("clock");
  }

  return (
    <DatePickerField
      {...field}
      label={label}
      title={label}
      summary={summary}
      timeOnly={timeOnly}
      step={step}
      requiredValue={required ? value : undefined}
      onOpen={() => {
        const initial = calendarDate(date);
        setDay(initial);
        setMonth(initial ?? calendarDate(today()) ?? new Date());
        setClock(readClock(time));
        setStep(timeOnly ? "clock" : "calendar");
      }}
      onClear={!required && value ? () => onChange("") : undefined}
      hideFooter={step === "calendar" && !day && (required || !value)}
      actions={
        step === "calendar"
          ? day && (
              <NavigationButton
                size="default"
                aria-label={t("date.editTime", { time: formatted })}
                onClick={() => setStep("clock")}
              >
                <Clock3 size={16} aria-hidden="true" />
                {formatted || t("date.chooseTime")}
                <ChevronRight size={16} aria-hidden="true" />
              </NavigationButton>
            )
          : undefined
      }
      applyLabel={t(timeOnly ? "date.applyTime" : "date.applyDateTime")}
      onApply={candidate && !error ? () => onChange(candidate) : undefined}
    >
      {step === "calendar" ? (
        <>
          <Calendar
            mode="single"
            required
            selected={day}
            month={month}
            onMonthChange={setMonth}
            onSelect={chooseDay}
          />
          <div className="ui-date-range-presets">
            <NavigationButton
              size="default"
              aria-label={t("time.today")}
              onClick={() => {
                const current = calendarDate(today());
                if (current) chooseDay(current);
              }}
            >
              {t("time.today")}
            </NavigationButton>
          </div>
        </>
      ) : (
        <>
          <div className="ui-clock-context">
            {selectedDate && (
              <NavigationButton
                size="default"
                aria-label={t("date.editDate", { date: dateLabel(selectedDate) })}
                onClick={() => setStep("calendar")}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                {dateLabel(selectedDate)}
              </NavigationButton>
            )}
            <span>{t("date.clockTime", { timezone: zone })}</span>
          </div>
          <ClockFields clock={clock} onChange={setClock} error={error} />
        </>
      )}
    </DatePickerField>
  );
}
