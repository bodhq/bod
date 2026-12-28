import { standaloneLabel } from "../../i18n/languages";
import { addDays, dateLabel, isSchoolDate, monday } from "../../time/school";

export function calendarDate(value?: string) {
  if (!value || !isSchoolDate(value)) return undefined;
  return new Date(
    Number(value.slice(0, 4)),
    Number(value.slice(5, 7)) - 1,
    Number(value.slice(8, 10)),
  );
}

export function calendarValue(value: Date) {
  return `${String(value.getFullYear()).padStart(4, "0")}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

// uzke pole zachova oba konce obdobi, pristupny nazev pouziva plny zapis.
export function compactRangeLabel(summary: string) {
  return summary.replace(/\s+/gu, "");
}

export function calendarRangeLabel(from: Date | undefined, to: Date | undefined, locale: string) {
  if (!from || !to) return "";
  const end = to.toLocaleDateString(locale, { day: "numeric", month: "numeric", year: "numeric" });
  if (calendarValue(from) === calendarValue(to)) return end;
  const start = from.toLocaleDateString(locale, {
    day: "numeric",
    month: "numeric",
    ...(from.getFullYear() === to.getFullYear() ? {} : { year: "numeric" as const }),
  });
  return `${start} – ${end}`;
}

export type CalendarSelection = "day" | "week" | "month";

export function selectionValue(date: Date, selection: CalendarSelection) {
  const value = calendarValue(date);
  if (selection === "week") return monday(value);
  if (selection === "month") return `${value.slice(0, 7)}-01`;
  return value;
}

// plny popisek zustava i ve ctecce, kratky zapis patri do uzkeho pole
export function dateSelectionLabel(
  value: string,
  selection: CalendarSelection,
  locale: string,
  showWeekday: boolean,
): { summary: string; compactSummary?: string } {
  const date = calendarDate(value);
  if (!date) return { summary: value };
  if (selection === "week") {
    const start = monday(value);
    const summary = calendarRangeLabel(
      calendarDate(start),
      calendarDate(addDays(start, 6)),
      locale,
    );
    return { summary, compactSummary: compactRangeLabel(summary) };
  }
  if (selection === "month") {
    return {
      summary: date.toLocaleDateString(locale, { month: "long", year: "numeric" }),
      compactSummary: date.toLocaleDateString(locale, { month: "short", year: "numeric" }),
    };
  }
  if (!showWeekday) return { summary: dateLabel(value) };
  const format = (weekday: "short" | "long") =>
    date.toLocaleDateString(locale, { weekday, day: "numeric", month: "numeric", year: "numeric" });
  return {
    summary: standaloneLabel(format("long"), locale),
    compactSummary: standaloneLabel(format("short"), locale),
  };
}
