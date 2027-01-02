import { usePointerFocus } from "@core/ui/hooks/usePointerFocus";
import { useDisclosureDismiss } from "@core/ui/navigation/hooks/useDisclosureDismiss";
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

it("respects nested surfaces and restores focus only for an unhandled Escape", () => {
  const trigger = document.createElement("button"),
    body = document.createElement("section"),
    option = document.createElement("button"),
    outside = document.createElement("button");
  document.body.append(trigger, body, outside);
  body.append(option);
  const rects = vi.fn(() => [new DOMRect()]);
  Object.defineProperty(trigger, "getClientRects", { value: rects });
  const dismiss = vi.fn();
  const { rerender } = renderHook(
    (open: boolean) => useDisclosureDismiss(open, { current: trigger }, () => body, dismiss),
    { initialProps: true },
  );
  outside.focus();
  fireEvent.click(trigger);
  fireEvent.click(option);
  const menu = document.createElement("div");
  menu.setAttribute("role", "menu");
  document.body.append(menu);
  fireEvent.click(menu);
  fireEvent.keyDown(outside, { key: "Escape" });
  menu.remove();
  fireEvent.keyDown(outside, { key: "Enter" });
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(outside);
  expect(outside).toHaveFocus();
  expect(dismiss).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(outside, { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(dismiss).toHaveBeenCalledTimes(2);
  rerender(false);
  fireEvent.click(outside);
  expect(dismiss).toHaveBeenCalledTimes(2);
});

it("preserves pointer focus during text editing and restores keyboard focus for navigation", () => {
  const input = document.createElement("textarea");
  document.body.append(input);
  const root = document.documentElement;
  const { unmount } = renderHook(usePointerFocus);
  const point = (isPrimary: boolean) =>
    fireEvent(input, Object.assign(new Event("pointerdown", { bubbles: true }), { isPrimary }));
  point(false);
  expect(root).not.toHaveAttribute("data-pointer-focus");
  point(true);
  for (const key of ["a", "Backspace", "Shift", "Unidentified"]) fireEvent.keyDown(input, { key });
  fireEvent.keyDown(input, { key: "v", metaKey: true });
  expect(root).toHaveAttribute("data-pointer-focus");
  fireEvent.keyDown(input, { key: "Tab" });
  expect(root).not.toHaveAttribute("data-pointer-focus");
  point(true);
  unmount();
  expect(root).not.toHaveAttribute("data-pointer-focus");
});
