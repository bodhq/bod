import { resolveEmojiData } from "@core/ui/forms/emoji-data";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(() => {
  vi.restoreAllMocks();
});

it("indexes Czech names with and without accents and keeps single skin variants", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const { locale, emojis } = await resolveEmojiData("cs-CZ", {});
  expect(locale).toBe("cs");
  const heart = emojis.find(({ emoji }) => emoji === "❤️");
  expect(heart?.tags).toEqual(expect.arrayContaining(["rudé srdce", "rude srdce"]));
  expect(emojis.filter(({ emoji }) => emoji === "👍🏽")).toHaveLength(1);
  expect(emojis.some(({ category }) => category === 2)).toBe(false);
});

it("falls back to English and stops at the first missing face version", async () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  canvas.mockReturnValue(null);
  const all = await resolveEmojiData("de", {});
  expect(all.locale).toBe("en");
  const missing = mustExist(
    all.emojis.find(
      (item) => item.category === 0 && item.version >= 14 && Array.from(item.emoji).length === 1,
    ),
  );
  const unavailable = new Set(
    all.emojis.filter((item) => item.version >= missing.version).map((item) => item.emoji),
  );
  canvas.mockReturnValue({
    measureText: (glyph: string) => ({
      width: unavailable.has(glyph) || glyph === "\u{10ffff}" ? 0 : 24,
    }),
  } as unknown as CanvasRenderingContext2D);
  const filtered = await resolveEmojiData("en", {});
  expect(filtered.emojis.some(({ emoji }) => emoji === "😀")).toBe(true);
  expect(filtered.emojis.some(({ emoji }) => unavailable.has(emoji))).toBe(false);
});
