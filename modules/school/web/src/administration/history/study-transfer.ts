import type { StudyEventRead } from "@bod/api-client";

import { zStudyEventCreate } from "@bod/api-client/zod.gen";
import { z } from "zod";

export const eventTypes = zStudyEventCreate.shape.event_type.options;

const event = zStudyEventCreate
  .pick({
    event_type: true,
    effective_on: true,
    reason_code: true,
    field_code: true,
    form_code: true,
  })
  .extend({ source_reference: z.string().trim().min(1).max(1000) })
  .strict();
const transfer = z.strictObject({
  version: z.literal(1),
  student_id: z.uuid(),
  institution_id: z.uuid(),
  events: z.array(event).min(1).max(500),
});
export type TransferEvent = z.infer<typeof event>;

export function studyTemplate(student: string, institution: string) {
  return JSON.stringify(
    {
      version: 1,
      student_id: student,
      institution_id: institution,
      events: [
        {
          event_type: "started",
          effective_on: "",
          reason_code: null,
          field_code: null,
          form_code: null,
          source_reference: "",
        },
      ],
    },
    null,
    2,
  );
}

export function parseTransfer(text: string, student: string, institution: string) {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "transfer.invalid" } as const;
  }
  const result = transfer.safeParse(data);
  if (!result.success) {
    const index = result.error.issues[0]?.path[1];
    return typeof index === "number"
      ? ({ error: "transfer.invalidRow", row: index + 1 } as const)
      : ({ error: "transfer.invalid" } as const);
  }
  if (result.data.student_id !== student || result.data.institution_id !== institution)
    return { error: "transfer.wrongScope" } as const;
  return { events: result.data.events };
}

function slot(row: Pick<TransferEvent, "effective_on" | "event_type">) {
  return `${row.effective_on}|${row.event_type}`;
}

function sameValues(a: TransferEvent, b: StudyEventRead) {
  return (
    a.source_reference === b.source_reference?.trim() &&
    (a.reason_code?.trim() || "") === (b.reason_code?.trim() || "") &&
    (a.field_code?.trim() || "") === (b.field_code?.trim() || "") &&
    (a.form_code?.trim() || "") === (b.form_code?.trim() || "")
  );
}

export function compareEvents(events: TransferEvent[], history: StudyEventRead[]) {
  const counts = new Map<string, number>();
  for (const item of events) counts.set(slot(item), (counts.get(slot(item)) ?? 0) + 1);
  const current = new Map<string, StudyEventRead[]>();
  const corrected = new Set<string>();
  for (const row of history) {
    const key = slot(row);
    if (row.superseded) corrected.add(key);
    else {
      const group = current.get(key) ?? [];
      group.push(row);
      current.set(key, group);
    }
  }
  return events.map((item) => {
    const key = slot(item);
    if (counts.get(key) !== 1) return "duplicate";
    const matches = current.get(key);
    if (matches)
      return matches.length === 1 && matches[0] && sameValues(item, matches[0])
        ? "present"
        : "conflict";
    if (corrected.has(key)) return "corrected";
    if (
      (item.event_type === "field_changed" && !item.field_code?.trim()) ||
      (item.event_type === "form_changed" && !item.form_code?.trim())
    )
      return "missingCode";
    return "missing";
  });
}
