import type { Row } from "@bod/core";

import { standaloneLabel } from "@bod/core";

export function dailyEndOverrides(parameters: Row): Record<string, string | null> {
  const value = parameters.latest_end_by_day;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([day, end]) => /^[1-7]$/.test(day) && (typeof end === "string" || end === null),
    ),
  );
}

export function dailyEnd(parameters: Row, day: number) {
  const overrides = dailyEndOverrides(parameters);
  return Object.hasOwn(overrides, String(day))
    ? overrides[String(day)]
    : String(parameters.latest_end ?? "");
}

export function dayName(
  day: number,
  language: string | undefined,
  width: "short" | "long" = "long",
) {
  return standaloneLabel(
    new Intl.DateTimeFormat(language, { weekday: width, timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, day)),
    ),
    language,
  );
}

export function dailyEndPriorities(parameters: Row): Record<string, number> {
  const value = parameters.day_weights;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([day, weight]) =>
        /^[1-7]$/.test(day) &&
        typeof weight === "number" &&
        Number.isInteger(weight) &&
        weight >= 1 &&
        weight <= 10,
    ),
  ) as Record<string, number>;
}
