import { addDays, type Row } from "@bod/core";

import calendarData from "./czech-terms.json";
import { daysOffPreview } from "./days-off";

const { groups } = calendarData;
export const districts = groups.flat().sort(new Intl.Collator("cs", { numeric: true }).compare);
export const holidaySource = calendarData.law;

type Schedule = {
  source: string;
  autumn: string[];
  christmasStart: string;
  christmasEnd: string;
  midyear: string;
  springStarts: string[];
  easterThursday: string;
  summerStart: string;
  summerEnd: string;
};

const schedules: Record<string, Schedule> = calendarData.schedules;

export const termKinds = [
  "public",
  "autumn",
  "christmas",
  "midyear",
  "spring",
  "easter",
  "summer",
] as const;
export type TermKind = (typeof termKinds)[number];

function interval(first: string, last: string) {
  const dates: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) dates.push(day);
  return dates;
}

export function czechTerms(year: Row, days: Row[], district: string) {
  const start = String(year.starts_on);
  const first = start.slice(0, 4);
  const second = Number(first) + 1;
  const schedule = schedules[first];
  if (!schedule || start !== `${first}-09-01` || String(year.ends_on) > `${second}-09-01`)
    return null;
  const spring = schedule.springStarts[groups.findIndex((group) => group.includes(district))];
  const easter = schedule.easterThursday;
  const terms: Record<TermKind, string[]> = {
    public: [
      ...["09-28", "10-28", "11-17", "12-24", "12-25", "12-26"].map((date) => `${first}-${date}`),
      `${second}-01-01`,
      addDays(easter, 1),
      addDays(easter, 4),
      ...["05-01", "05-08", "07-05", "07-06"].map((date) => `${second}-${date}`),
    ],
    autumn: schedule.autumn,
    christmas: interval(schedule.christmasStart, schedule.christmasEnd),
    midyear: [schedule.midyear],
    spring: spring ? interval(spring, addDays(spring, 6)) : [],
    easter: [easter],
    summer: interval(schedule.summerStart, schedule.summerEnd),
  };
  const available = daysOffPreview(
    { from: start, to: addDays(String(year.ends_on), -1) },
    year,
    days,
  );
  if (!available) return null;
  const eligible = new Set(available.dates);
  return { source: schedule.source, terms, eligible, existing: available.skipped };
}

// pri soubehu ma svatek prednost, datum se zapisuje pouze jednou.
export function selectedTerms(
  calendar: NonNullable<ReturnType<typeof czechTerms>>,
  selected: TermKind[],
) {
  const reasons = new Map<string, TermKind>();
  for (const kind of termKinds) {
    if (!selected.includes(kind)) continue;
    for (const date of calendar.terms[kind]) if (!reasons.has(date)) reasons.set(date, kind);
  }
  return {
    dates: [...reasons.keys()].filter((date) => calendar.eligible.has(date)).sort(),
    reasons,
    weekends: 0,
    skipped: calendar.existing.filter((row) => reasons.has(String(row.calendar_date))),
  };
}
