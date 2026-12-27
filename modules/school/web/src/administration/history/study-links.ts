import type { StudyEventRead } from "@bod/api-client";

type Event = Pick<
  StudyEventRead,
  "id" | "event_type" | "effective_on" | "superseded" | "student_id" | "institution_id"
>;

type Link = {
  start?: string;
  months?: { full: number; touched: number; total?: number; overLimit: boolean };
  warning?:
    | "review.departureDuringBreak"
    | "review.concurrentChanges"
    | "review.ambiguousTransition"
    | "review.overlappingBreaks"
    | "review.missingBreak";
};

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
}

// den navratu nebo odchodu do intervalu nepocitame
function periodMonths(start: string, stop: string) {
  const first = monthIndex(start);
  const end = monthIndex(stop);
  const last = end - Number(stop.endsWith("-01"));
  const full = Math.max(0, end - first - Number(!start.endsWith("-01")));
  const overLimit = end - first > 24 || (end - first === 24 && stop.slice(8) > start.slice(8));
  return { first, last, full, touched: last - first + 1, overLimit };
}

// vazby odvozujeme jen z cele historie jednoho zaka v jednom zarizeni
export function studyLinks(
  rows: readonly Event[],
  student: string,
  institution: string,
  complete: boolean,
) {
  const links = new Map<string, Link>();
  if (!complete) return links;
  const dates = new Map<string, Event[]>();
  for (const row of rows) {
    if (row.superseded || row.student_id !== student || row.institution_id !== institution)
      continue;
    const group = dates.get(row.effective_on) ?? [];
    group.push(row);
    dates.set(row.effective_on, group);
  }
  let start: Event | undefined;
  let ambiguous = false;
  let total: number | undefined;
  let lastMonth = -1;
  for (const date of [...dates.keys()].sort()) {
    const group = dates.get(date) ?? [];
    const fields = group.filter((row) => row.event_type === "field_changed");
    const modes = group.filter((row) => row.event_type === "form_changed");
    if (fields.length && modes.length)
      for (const row of [...fields, ...modes])
        links.set(row.id, { warning: "review.concurrentChanges" });
    const transitions = group.filter(
      (row) => row.event_type !== "field_changed" && row.event_type !== "form_changed",
    );
    const [event] = transitions;
    if (!event) continue;
    if (transitions.length > 1) {
      total = undefined;
      for (const row of transitions) links.set(row.id, { warning: "review.ambiguousTransition" });
      start = undefined;
      ambiguous = true;
      continue;
    }
    if (event.event_type === "interrupted") {
      if (start || ambiguous) {
        total = undefined;
        if (start) links.set(start.id, { warning: "review.overlappingBreaks" });
        links.set(event.id, {
          warning: ambiguous ? "review.ambiguousTransition" : "review.overlappingBreaks",
        });
        ambiguous = true;
        start = undefined;
      } else start = event;
      continue;
    }
    if (
      event.event_type === "resumed" ||
      event.event_type === "ended" ||
      event.event_type === "transfer_out"
    ) {
      if (start) {
        const { first, last, ...months } = periodMonths(start.effective_on, date);
        if (total !== undefined) total += Math.max(0, last - Math.max(first - 1, lastMonth));
        lastMonth = last;
        links.set(event.id, {
          months: { ...months, total },
          start: start.effective_on,
          warning: event.event_type === "resumed" ? undefined : "review.departureDuringBreak",
        });
      } else if (event.event_type === "resumed") {
        total = undefined;
        links.set(event.id, {
          warning: ambiguous ? "review.ambiguousTransition" : "review.missingBreak",
        });
      }
      if (event.event_type !== "resumed") total = undefined;
    } else {
      total = 0;
      lastMonth = -1;
    }
    start = undefined;
    ambiguous = false;
  }
  return links;
}
