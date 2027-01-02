import { useActiveNavigation } from "@core/ui/navigation/useActiveNavigation";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

function Tabs({ active }: { active: string }) {
  const ref = useActiveNavigation(active, '[aria-selected="true"]', "selection");
  return (
    <nav ref={ref} className="nav-list" data-orientation="horizontal">
      {["a", "b"].map((id) => (
        <button type="button" key={id} role="tab" aria-selected={active === id}>
          {id}
        </button>
      ))}
    </nav>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [0, "slide", "bod-selection", "animationend"],
  [48, "fade", "bod-selection-fade", "animationcancel"],
] as const)("moves selection across a vertical offset of %i", (top, mode, animationName, event) => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const view = render(<Tabs active="a" />);
  const [a, b] = screen.getAllByRole("tab");
  vi.spyOn(mustExist(a), "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 44));
  vi.spyOn(mustExist(b), "getBoundingClientRect").mockReturnValue(new DOMRect(108, top, 200, 44));
  view.rerender(<Tabs active="b" />);
  const target = mustExist(b);
  expect(target.dataset.movingSelection).toBe(mode);
  expect(target.style.getPropertyValue("--selection-left")).toBe(top ? "" : "-108px");
  expect(target.style.getPropertyValue("--selection-scale")).toBe(top ? "" : "0.5");
  fireEvent(target, Object.assign(new Event(event), { animationName: "unrelated" }));
  expect(target.dataset.movingSelection).toBe(mode);
  fireEvent(target, Object.assign(new Event(event), { animationName }));
  expect(target.dataset.movingSelection).toBeUndefined();
  expect(target.style.getPropertyValue("--selection-left")).toBe("");
  expect(target.style.getPropertyValue("--selection-scale")).toBe("");
});
