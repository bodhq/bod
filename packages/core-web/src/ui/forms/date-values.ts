import { isSchoolDate } from "../../time/school";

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
