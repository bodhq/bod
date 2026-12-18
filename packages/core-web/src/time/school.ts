import { i18n, i18n as moduleI18n } from "../i18n/runtime";

let currentTimeZone = "Europe/Prague";

export function schoolTimeZone() {
  return currentTimeZone;
}

export function setSchoolTimeZone(timezone: string) {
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
  return new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleString(
    i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ",
    {
      timeZone: value.length === 10 ? "UTC" : schoolTimeZone(),
      dateStyle: "medium",
      ...(withTime ? { timeStyle: "short" as const } : {}),
    },
  );
}
export function localInstant(value: string): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: schoolTimeZone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
  return parts.replace(" ", "T");
}
export function schoolInstant(value: string): string {
  const target = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(target)) throw new Error(moduleI18n.t("core:copy.enterAValidDateAndTime"));
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const rendered = Date.parse(`${localInstant(new Date(instant).toISOString())}:00Z`);
    instant += target - rendered;
  }
  if (localInstant(new Date(instant).toISOString()) !== value)
    throw new Error(moduleI18n.t("core:copy.thisLocalTimeDoesNotExistBecause"));
  return new Date(instant).toISOString();
}

export function schoolDay(instant: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: schoolTimeZone() }).format(new Date(instant));
}

export function timeLabel(instant: string): string {
  return new Date(instant).toLocaleTimeString(i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ", {
    timeZone: schoolTimeZone(),
    hour: "2-digit",
    minute: "2-digit",
  });
}
