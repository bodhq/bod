import type { StudyEventRead } from "@bod/api-client";

import {
  compareEvents,
  parseTransfer,
  studyTemplate,
  type TransferEvent,
} from "@modules/school/administration/history/study-transfer";
import { expect, it } from "vitest";

const student = "aef6b2eb-07c4-48ef-89c5-135636fea106";
const institution = "40d76abe-96aa-4ca0-bbb8-3d4bdfaaed17";
const item: TransferEvent = {
  event_type: "field_changed",
  field_code: "A",
  source_reference: "test",
  effective_on: "2026-03-01",
};

function parse(events: unknown[], target = student) {
  return parseTransfer(
    JSON.stringify({ version: 1, student_id: target, institution_id: institution, events }),
    student,
    institution,
  );
}

it("binds the transfer to one student and institution", () => {
  expect(parse([item]).events).toEqual([item]);
  expect(parse([item], institution).error).toBe("transfer.wrongScope");
  expect(parseTransfer(studyTemplate(student, institution), student, institution).error).toBe(
    "transfer.invalidRow",
  );
});
it("rejects malformed, oversized and out-of-contract data without accepting partial rows", () => {
  for (const bad of [
    { effective_on: "2026-02-29" },
    { source_reference: "  " },
    { event_type: "other" },
    { corrects_event_id: student },
  ]) {
    expect(parse([item, { ...item, ...bad }])).toEqual({ error: "transfer.invalidRow", row: 2 });
  }
  expect(parse(Array(501).fill(item)).error).toBe("transfer.invalid");
  expect(parseTransfer("{", student, institution).error).toBe("transfer.invalid");
});
it("distinguishes existing, superseded, duplicate, incomplete and new events", () => {
  const stored = { ...item, id: "old" } as StudyEventRead;
  expect(compareEvents([item], [stored])).toEqual(["present"]);
  expect(compareEvents([item], [{ ...stored, field_code: "B" }])).toEqual(["conflict"]);
  expect(compareEvents([item], [{ ...stored, superseded: true }])).toEqual(["corrected"]);
  expect(compareEvents([item, item], [])).toEqual(["duplicate", "duplicate"]);
  expect(compareEvents([item, { ...item, event_type: "form_changed" }], [])).toEqual([
    "missing",
    "missingCode",
  ]);
});
