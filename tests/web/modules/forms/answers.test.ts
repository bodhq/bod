import type { FormField } from "@bod/api-client";

import {
  answerSheet,
  fieldProblem,
  readAnswers,
  visibleFields,
} from "@modules/forms/responses/answers";
import { expect, it } from "vitest";

function field(id: string, type: FormField["type"], options: Partial<FormField> = {}): FormField {
  return { id, label: id, type, required: true, ...options };
}

it("resolves forward dependencies and excludes answers and uploads below a hidden parent", () => {
  const fields = [
    field("detail", "text", { visible_when: [{ field_id: "file", operator: "answered" }] }),
    field("file", "file", {
      visible_when: [{ field_id: "topics", operator: "contains", value: "A" }],
    }),
    field("topics", "multiple_choice", {
      options: ["A", "B"],
      visible_when: [{ field_id: "skip", value: false }],
    }),
    field("skip", "boolean"),
  ];
  const pending = { file: [new File(["data"], "document.pdf")] };
  const draft = { topics: ["A"], detail: "poznámka", skip: false };
  expect(answerSheet(fields, draft, pending)).toMatchObject({
    answers: draft,
    count: 4,
    missing: [],
    hidden: false,
  });
  const result = answerSheet(fields, { ...draft, skip: true }, pending);
  expect(result.answers).toEqual({ skip: true });
  expect(result.hidden).toBe(true);
  expect(result.visible.map((row) => row.id)).toEqual(["skip"]);
  expect(result.missing).toEqual([]);
});

it("does not satisfy a condition with a missing, cyclic or inherited answer", () => {
  const dependency = (id: string, field_id: string) =>
    field(id, "text", {
      visible_when: [{ field_id, operator: "not_equals", value: "skip" }],
    });
  const fields = [
    dependency("a", "b"),
    dependency("b", "a"),
    dependency("unknown", "none"),
    dependency("detail", "constructor"),
    field("constructor", "text"),
  ];
  const answers = readAnswers({ a: "one", b: "two", bad: [1, "x"], invalid: {}, empty: null });
  expect(answers).toEqual({ a: "one", b: "two" });
  expect(visibleFields(fields, answers).map((row) => row.id)).toEqual(["constructor"]);
  expect(answerSheet(fields, answers, {}).missing).toEqual(["constructor"]);
});

it.each([
  ["0", 0, undefined],
  [" 1,25 ", 1.25, undefined],
  ["2e-2", 0.02, undefined],
  ["1e-7", 1e-7, "answer.precision"],
  ["-1", -1, "answer.range"],
  ["2.1", 2.1, "answer.range"],
  ["0x10", NaN, "answer.number"],
  ["1,2.3", NaN, "answer.number"],
] as const)("validates decimal input %s and counts only valid answers", (raw, expected, issue) => {
  const fields = [field("score", "number", { minimum: 0, maximum: 2, decimal_places: 2 })];
  const sheet = answerSheet(fields, { score: raw }, {});
  expect(sheet.answers.score).toBe(expected);
  expect(sheet.errors.get("score")).toBe(issue);
  expect(sheet.count).toBe(issue ? 0 : 1);
});

it("checks leap dates, inclusive bounds and Unicode text length", () => {
  const day = field("day", "date", { min_date: "2024-02-29", max_date: "2025-03-01" });
  for (const date of ["2024-02-29", "2025-03-01"]) expect(fieldProblem(day, date)).toBeUndefined();
  for (const date of ["2024-02-28", "2025-02-29", "2025-03-02", "0000-01-01"])
    expect(fieldProblem(day, date)).toBe("answer.date");
  const text = field("text", "short_text", { min_length: 1, max_length: 1 });
  expect(fieldProblem(text, "🙂")).toBeUndefined();
  expect(fieldProblem(text, "🙂🙂")).toBe("answer.length");
});

it("rejects duplicate choices, out-of-range ratings and invalid stored types", () => {
  const options = ["A", "B", "C"];
  const multi = field("multi", "multiple_choice", { options, min_choices: 2, max_choices: 2 });
  expect(fieldProblem(multi, ["A", "A"])).toBe("answer.invalid");
  expect(fieldProblem(multi, ["A"])).toBe("answer.choices");
  expect(fieldProblem(multi, options)).toBe("answer.choices");
  expect(fieldProblem(multi, ["B", "C"])).toBeUndefined();
  const rating = field("rating", "rating", { rating_labels: options });
  for (const score of [0, 1.5, 4]) expect(fieldProblem(rating, score)).toBe("answer.invalid");
  expect(fieldProblem(rating, 3)).toBeUndefined();
  expect(fieldProblem(field("x", "boolean"), "false")).toBe("answer.invalid");
  expect(fieldProblem(field("x", "choice", { options }), "D")).toBe("answer.invalid");
});

it("checks file identity and combines queued files with stored files against the limit", () => {
  const upload = field("file", "file", { max_files: 2 });
  const id = crypto.randomUUID();
  expect(fieldProblem(upload, [id], 1)).toBeUndefined();
  expect(fieldProblem(upload, [id], 2)).toBe("answer.files");
  expect(fieldProblem(upload, [id, id])).toBe("answer.files");
  expect(fieldProblem(upload, ["missing"])).toBe("answer.invalid");
});
