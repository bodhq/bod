import { type DayButtonProps, DayPicker, type DayPickerProps } from "@daypicker/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";

import { getLanguage, useTranslation } from "../../i18n/runtime";
import { today } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { calendarDate, calendarValue } from "./date-values";
import { Select } from "./Select";

function CalendarDay({ day, modifiers, ...props }: DayButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus({ preventScroll: true });
  }, [modifiers.focused]);
  return (
    <NavigationButton
      {...props}
      ref={ref}
      aria-label={props["aria-label"] ?? calendarValue(day.date)}
      className="ui-calendar-day"
      data-date={calendarValue(day.date)}
    />
  );
}

// pro vyber dne v mesici, pro prehled udalosti pouzij AgendaMonth.
export function Calendar({
  month,
  onMonthChange,
  minDate,
  maxDate,
  hideDays = false,
  selectWeek = false,
  ...props
}: DayPickerProps & {
  month: Date;
  onMonthChange: (month: Date) => void;
  minDate?: Date;
  maxDate?: Date;
  hideDays?: boolean;
  selectWeek?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const language = getLanguage(i18n.language);
  const firstYear = minDate?.getFullYear() ?? Math.min(1900, month.getFullYear());
  const lastYear =
    maxDate?.getFullYear() ?? Math.max(new Date().getFullYear() + 20, month.getFullYear());
  const months = Array.from({ length: 12 }, (_, index) => new Date(month.getFullYear(), index, 1));
  const move = (offset: number) =>
    onMonthChange(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  return (
    <div className="ui-calendar" data-select-week={selectWeek || undefined}>
      <div className="ui-calendar-navigation">
        <NavigationButton
          aria-label={t("date.previousMonth")}
          disabled={
            !!minDate &&
            month.getFullYear() * 12 + month.getMonth() <=
              minDate.getFullYear() * 12 + minDate.getMonth()
          }
          onClick={() => move(-1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </NavigationButton>
        <Select
          variant="navigation"
          aria-label={t("date.month")}
          value={String(month.getMonth())}
          onValueChange={(value) => onMonthChange(new Date(month.getFullYear(), Number(value), 1))}
        >
          {months.map((date, index) => (
            <option
              key={String(index)}
              value={String(index)}
              disabled={
                (!!minDate && date < new Date(minDate.getFullYear(), minDate.getMonth(), 1)) ||
                (!!maxDate && date > maxDate)
              }
            >
              {date.toLocaleDateString(language.format, { month: "long" })}
            </option>
          ))}
        </Select>
        <Select
          variant="navigation"
          aria-label={t("date.year")}
          value={String(month.getFullYear())}
          onValueChange={(value) => {
            const next = new Date(Number(value), month.getMonth(), 1);
            onMonthChange(
              minDate && next < new Date(minDate.getFullYear(), minDate.getMonth(), 1)
                ? minDate
                : maxDate && next > maxDate
                  ? maxDate
                  : next,
            );
          }}
        >
          {Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index).map(
            (year) => (
              <option key={year} value={String(year)}>
                {year}
              </option>
            ),
          )}
        </Select>
        <NavigationButton
          aria-label={t("date.nextMonth")}
          disabled={
            !!maxDate &&
            month.getFullYear() * 12 + month.getMonth() >=
              maxDate.getFullYear() * 12 + maxDate.getMonth()
          }
          onClick={() => move(1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </NavigationButton>
      </div>
      {!hideDays && (
        <DayPicker
          {...props}
          month={month}
          onMonthChange={onMonthChange}
          locale={language.calendar}
          weekStartsOn={1}
          today={calendarDate(today())}
          startMonth={minDate}
          endMonth={maxDate}
          hideNavigation
          fixedWeeks={props.fixedWeeks ?? true}
          showOutsideDays={props.showOutsideDays ?? true}
          components={{ DayButton: CalendarDay }}
          classNames={{
            root: "ui-calendar-grid",
            month_caption: "sr-only",
            month_grid: "ui-calendar-table",
            day: "ui-calendar-cell",
            weekday: "ui-calendar-weekday",
            outside: "ui-calendar-outside",
            disabled: "ui-calendar-disabled",
            selected: "ui-calendar-selected",
            range_start: "ui-calendar-range-start",
            range_end: "ui-calendar-range-end",
            range_middle: "ui-calendar-range-middle",
            today: "ui-calendar-today",
          }}
        />
      )}
    </div>
  );
}
