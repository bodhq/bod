import { formatLocale } from "../i18n/languages";
import { i18n } from "../i18n/runtime";

let currentTimeZone = "Europe/Prague";
let instantFormat: Intl.DateTimeFormat | undefined;
const formats = new Map<string, Intl.DateTimeFormat>();

// stejny format pouzivaji vsechny radky rozvrhu a tridnice
function displayFormat(timeZone: string, style: "date" | "dateTime" | "time") {
  const locale = formatLocale(i18n.language);
  const key = `${locale}:${timeZone}:${style}`;
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      timeZone,
      ...(style === "time"
        ? { hour: "2-digit", minute: "2-digit" }
        : { dateStyle: "medium", timeStyle: style === "dateTime" ? "short" : undefined }),
    });
    formats.set(key, formatter);
  }
  return formatter;
}

export function schoolTimeZone() {
  return currentTimeZone;
}

export function setSchoolTimeZone(timezone: string) {
  if (currentTimeZone === timezone) return;
  dayFormat = undefined;
  instantFormat = undefined;
  formats.clear();
  currentTimeZone = timezone;
}

export function today(): string {
  return schoolDay(new Date().toISOString());
}

export function addDays(day: string, count: number): string {
  const value = new Date(`${day}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export function isSchoolDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function monday(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -(weekday === 0 ? 6 : weekday - 1));
}

export function dateLabel(value: string, withTime = false) {
  const calendarDate = value.length === 10;
  const date = new Date(calendarDate ? `${value}T12:00:00Z` : value);
  if (!Number.isFinite(date.getTime())) return date.toLocaleString();
  return displayFormat(
    calendarDate ? "UTC" : schoolTimeZone(),
    withTime ? "dateTime" : "date",
  ).format(date);
}

export function localInstant(value: string): string {
  instantFormat ??= new Intl.DateTimeFormat("sv-SE", {
    timeZone: schoolTimeZone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return instantFormat.format(new Date(value)).replace(" ", "T");
}

export function schoolInstant(value: string): string {
  const target = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(target)) throw new Error(i18n.t("core:copy.enterAValidDateAndTime"));
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const rendered = Date.parse(`${localInstant(new Date(instant).toISOString())}:00Z`);
    instant += target - rendered;
  }
  if (localInstant(new Date(instant).toISOString()) !== value)
    throw new Error(i18n.t("core:copy.thisLocalTimeDoesNotExistBecause"));
  return new Date(instant).toISOString();
}

let dayFormat: Intl.DateTimeFormat | undefined;

export function schoolDay(instant: string): string {
  dayFormat ??= new Intl.DateTimeFormat("sv-SE", { timeZone: schoolTimeZone() });
  return dayFormat.format(new Date(instant));
}

export function timeLabel(instant: string): string {
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) return date.toLocaleTimeString();
  return displayFormat(schoolTimeZone(), "time").format(date);
}
