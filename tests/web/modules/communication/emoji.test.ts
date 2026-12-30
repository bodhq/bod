import { standaloneEmojiCount } from "@modules/communication/messages/emoji";
import { expect, it } from "vitest";

it("counts complete emoji clusters in a standalone message", () => {
  expect(standaloneEmojiCount(" 👩🏽‍🏫 🇨🇿 1️⃣ ❤️ 👨‍👩‍👧‍👦 ")).toBe(5);
  expect(standaloneEmojiCount("👍🏼")).toBe(1);
});

it.each([
  "",
  "👍 Ahoj",
  "☀︎",
  "©",
  "1",
  "🙂🙂🙂🙂🙂🙂",
])("keeps %s in the normal text bubble", (body) => {
  expect(standaloneEmojiCount(body)).toBe(0);
});
