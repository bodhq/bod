import { Blob } from "node:buffer";

import { previewTable, readDelimited } from "@core/media/delimited";
import { readTextPreview } from "@core/media/text-preview";
import { expect, it, vi } from "vitest";

it.each([
  "ž",
  "📘",
  "文",
])("counts %s the same way as the server, without a BOM", async (symbol) => {
  const text = symbol.repeat(8000);
  const file = new Blob(["\uFEFF", text]);
  expect(await readTextPreview(file)).toEqual({ text, truncated: false });
  const longer = new Blob([file, "📘".repeat(9000)]);
  const slice = vi.spyOn(longer, "slice");
  expect(await readTextPreview(longer)).toEqual({ text, truncated: true });
  expect(slice.mock.calls[0][1]).toBeLessThan(longer.size);
});
it("never splits the surrogate pair of the last visible character", async () => {
  const text = `${"a".repeat(7999)}📘`;
  expect(await readTextPreview(new Blob([text, "more"]))).toEqual({ text, truncated: true });
});

it("preserves embedded delimiters, line breaks and escaped quotes", () => {
  expect(previewTable('\uFEFFJméno;Poznámka\r\n"Žák; A";"řádek\n""citace"""', false)).toEqual({
    head: ["Jméno", "Poznámka"],
    rows: [{ id: "0", values: ["Žák; A", 'řádek\n"citace"'] }],
  });
  expect(previewTable("A\tB\n1\t2", true)?.head).toEqual(["A", "B"]);
  expect(previewTable("A,B\n1,2", true)).toBeNull();
  expect(readDelimited("A,B\n1,2\n3,4", ",", 2)).toHaveLength(2);
});

it.each([
  'A,B\na,"bad',
  'A,B\n"bad"x,2',
  'A,B\na"b,2',
  "A,A\n1,2",
  "A,B\n1",
  "A, \n1,2",
  `A,B\n${"1,2\n".repeat(101)}`,
])("falls back to plain text for ambiguous or incomplete tables %#", (text) => {
  expect(previewTable(text, false)).toBeNull();
});
