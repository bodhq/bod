import { afterEach, expect, it, vi } from "vitest";

import {
  fitPermanentSheet,
  printPermanentTimetable,
} from "../../../../modules/timetable/web/src/exports/print-permanent";

const root = document.documentElement;
const original = root.style.cssText;
afterEach(() => {
  root.style.cssText = original;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["portrait", 300],
  ["rotated", 200],
] as const)("fits %s pages independently and clears stale scales", (orientation, available) => {
  const pages = document.createElement("section");
  pages.dataset.orientation = orientation;
  pages.style.padding = "10px";
  Object.defineProperties(pages, { clientWidth: { value: 220 }, clientHeight: { value: 320 } });
  for (const height of [available, available + 1, 398]) {
    const sheet = document.createElement("div");
    sheet.className = "permanent-sheet";
    sheet.style.setProperty("--sheet-scale", "0.1");
    Object.defineProperty(sheet, "scrollHeight", { value: height });
    pages.append(sheet);
  }
  fitPermanentSheet(pages);
  expect(
    [...pages.children].map((node) =>
      (node as HTMLElement).style.getPropertyValue("--sheet-scale"),
    ),
  ).toEqual(["", "", String(available / 400)]);
});

it("reports a blocked print window", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  expect(await printPermanentTimetable(document.body, "Rozvrh")).toBe(false);
});

it.each([
  "ready",
  "offline",
  "closed",
  "failed",
])("isolates printable content when %s", async (state) => {
  const doc = document.implementation.createHTMLDocument();
  const add = vi.fn();
  Object.defineProperty(doc, "fonts", { value: { add, ready: Promise.resolve() } });
  const popup = {
    document: doc,
    closed: state === "closed",
    print: vi.fn(),
    focus: vi.fn(),
    close: vi.fn(),
    opener: window,
  };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  vi.stubGlobal(
    "FontFace",
    class {
      async load() {
        return this;
      }
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (state === "offline") throw new TypeError("offline");
      return new Response("<svg/>");
    }),
  );
  Object.defineProperty(doc, "images", {
    get() {
      return [...doc.querySelectorAll("img")].map((image) =>
        Object.assign(image, { decode: async () => {} }),
      );
    },
  });
  root.style.setProperty("--font-jakarta", '"Jakarta"');
  root.style.setProperty("--bod-light-text", "#123");
  const source = document.createElement("section");
  source.dataset.orientation = state === "ready" ? "landscape" : "rotated";
  source.innerHTML = "<img><p>2.A</p>";
  if (state === "failed")
    popup.print.mockImplementation(() => {
      throw new Error("printer");
    });
  const result = printPermanentTimetable(source, "2.A <test>");
  if (state === "failed") {
    await expect(result).rejects.toThrow("printer");
    expect(popup.close).toHaveBeenCalledOnce();
    return;
  }
  await expect(result).resolves.toBe(true);
  expect(popup.opener).toBeNull();
  expect(popup.print).toHaveBeenCalledTimes(state === "closed" ? 0 : 1);
  expect(doc.title).toBe("2.A <test>");
  expect(doc.head.querySelector("style")?.textContent).toContain(
    state === "ready" ? "A4 landscape" : "A4 portrait",
  );
  expect(doc.documentElement.style.getPropertyValue("--bod-light-text")).toBe("#123");
  expect(doc.body.textContent).toBe("2.A");
  expect(source.querySelector("img")?.hasAttribute("src")).toBe(false);
  if (state === "offline") expect(doc.images).toHaveLength(0);
  else {
    expect(add).toHaveBeenCalledOnce();
    expect(doc.images[0]?.src).toMatch(/^data:image/);
  }
});
