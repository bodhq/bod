import type { ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel, isSchoolDate, schoolDay, schoolInstant } from "../../time/school";
import { Stack } from "../layout/Flow";
import { NavigationButton } from "../navigation/NavigationButton";
import { Calendar } from "./Calendar";
import { DatePicker } from "./DatePicker";
import { calendarDate, calendarValue } from "./date-values";

export function monthRange(day: string) {
  const from = `${day.slice(0, 7)}-01`;
  const next = `${addDays(from, 32).slice(0, 7)}-01`;
  return { from, to: addDays(next, -1) };
}

export function agendaPeriod(month: string, requested: string, today: string, monthly: boolean) {
  const validDay = isSchoolDate(requested);
  const range = monthRange(isSchoolDate(month) ? month : validDay ? requested : today);
  return {
    range,
    selected:
      monthly && validDay && requested >= range.from && requested <= range.to ? requested : "",
    start: schoolInstant(`${range.from}T00:00`),
    end: schoolInstant(`${addDays(range.to, 1)}T00:00`),
  };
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

// pro mesic s udalostmi, pro zadani data do formulare pouzij DatePicker.
// externalPicker vyzaduje v liste vyber dne i mesice ovladatelny klavesnici.
// na uzke obrazovce tato lista nahrazuje celou mrizku.
export function AgendaMonth({
  month,
  day,
  entries,
  externalPicker = false,
  onMonth,
  onDay,
  children,
}: {
  month: string;
  day: string;
  entries: readonly string[];
  externalPicker?: boolean;
  onMonth: (first: string) => void;
  onDay: (day: string) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const date of entries) counts.set(date, (counts.get(date) ?? 0) + 1);
  return (
    <div className="ui-agenda-month" data-external-picker={externalPicker || undefined}>
      <div className="ui-agenda-panes">
        <div className="ui-stack" data-grid-only={(externalPicker && !day) || undefined}>
          <div className="ui-agenda-grid">
            <Calendar
              fixedWeeks={false}
              showOutsideDays={false}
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
          {!externalPicker && (
            <div className="ui-agenda-compact">
              <DatePicker
                aria-label={t("date.label")}
                value={day}
                emptyMonth={month}
                onChange={onDay}
              />
            </div>
          )}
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
        <Stack>{children}</Stack>
      </div>
    </div>
  );
}
