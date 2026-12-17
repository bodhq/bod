import type { ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel, schoolDay } from "../../time/school";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePicker } from "./DatePicker";
import { calendarDate, calendarValue } from "./date-values";

export function monthRange(day: string) {
  const from = `${day.slice(0, 7)}-01`;
  const next = `${addDays(from, 32).slice(0, 7)}-01`;
  return { from, to: addDays(next, -1) };
}

export function daysInPeriod(start: string, end: string, range: { from: string; to: string }) {
  const first = schoolDay(start);
  const last = schoolDay(new Date(Date.parse(end) - 1).toISOString());
  const days = [];
  for (
    let day = first < range.from ? range.from : first;
    day <= last && day <= range.to;
    day = addDays(day, 1)
  )
    days.push(day);
  return days;
}

export function AgendaMonth({
  month,
  day,
  entries,
  onMonth,
  onDay,
  children,
}: {
  month: string;
  day: string;
  entries: readonly string[];
  onMonth: (first: string) => void;
  onDay: (day: string) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const date of entries) counts.set(date, (counts.get(date) ?? 0) + 1);
  return (
    <div className="ui-agenda-month">
      <div className="ui-agenda-panes">
        <div className="ui-stack">
          <div className="ui-agenda-grid">
            <Calendar
              mode="single"
              month={calendarDate(month) ?? new Date()}
              onMonthChange={(date) => onMonth(calendarValue(date))}
              selected={calendarDate(day)}
              onSelect={(date) => onDay(date ? calendarValue(date) : "")}
              modifiers={{ marked: (date) => counts.has(calendarValue(date)) }}
              modifiersClassNames={{ marked: "ui-calendar-marked" }}
              labels={{
                labelDayButton: (date) => {
                  const key = calendarValue(date);
                  const count = counts.get(key);
                  return count
                    ? t("date.entries", { date: dateLabel(key), count })
                    : dateLabel(key);
                },
              }}
            />
          </div>
          <div className="ui-agenda-compact">
            <DatePicker
              aria-label={t("date.label")}
              value={day}
              emptyMonth={month}
              onChange={onDay}
            />
          </div>
          {day && (
            <NavigationButton
              size="default"
              aria-label={t("date.wholeMonth")}
              onClick={() => onDay("")}
            >
              {t("date.wholeMonth")}
            </NavigationButton>
          )}
        </div>
        <div className="ui-stack">{children}</div>
      </div>
    </div>
  );
}
