import { observeScrollEdges } from "@core/ui/navigation/scroll-edges";
import { expect, it } from "vitest";

it("fades only clipped edges and clears them after a filter empties the list", async () => {
  const list = document.createElement("div");
  list.style.overflowY = "auto";
  list.append(document.createElement("div"));
  Object.defineProperties(list, {
    clientHeight: { value: 100 },
    scrollHeight: { get: () => (list.childElementCount ? 300 : 100) },
  });
  const stop = observeScrollEdges(list);
  expect(list.hasAttribute("data-fade-top")).toBe(false);
  expect(list.hasAttribute("data-fade-bottom")).toBe(true);
  list.scrollTop = 200;
  list.dispatchEvent(new Event("scroll"));
  expect(list.hasAttribute("data-fade-top")).toBe(true);
  expect(list.hasAttribute("data-fade-bottom")).toBe(false);
  list.replaceChildren();
  await Promise.resolve();
  expect(list.hasAttribute("data-fade-top")).toBe(false);
  stop?.();
});
