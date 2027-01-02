import type { ReactNode } from "react";

import {
  contextAnchor,
  contextFallback,
  contextSurface,
  releaseContext,
} from "@core/ui/overlays/context-menu";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  vi.restoreAllMocks();
});

function setup(child: ReactNode = <button type="button">Target</button>, fallback = false) {
  const view = render(
    <div {...(fallback ? contextFallback : contextSurface)}>
      {child}
      <div data-context-menu="" data-context-fallback="" />
    </div>,
  );
  const surface = mustExist(view.container.firstElementChild);
  const target = surface.firstElementChild as HTMLElement;
  const panel = surface.lastElementChild as HTMLElement;
  const rect = new DOMRect(12, 30, 80, 32);
  vi.spyOn(target, "getBoundingClientRect").mockReturnValue(rect);
  vi.spyOn(target, "getClientRects").mockReturnValue(Object.assign([rect], { item: () => rect }));
  panel.showPopover = vi.fn();
  vi.spyOn(panel, "matches").mockReturnValue(false);
  return { target, panel, ...view };
}

it.each([
  { key: "ContextMenu" },
  { key: "F10", shiftKey: true },
])("anchors keyboard requests below the focused control %j", (keys) => {
  const { target, panel } = setup();
  expect(fireEvent.keyDown(target, keys)).toBe(false);
  expect(contextAnchor(panel)).toMatchObject({ x: 36, y: 62, origin: target });
  expect(releaseContext(panel)).toBe(target);
  expect(contextAnchor(panel)).toBeUndefined();
});

it("retains the selected link text only when hit and repositions an open menu", () => {
  const { target, panel } = setup(<a href="https://example.test/">Zprávy</a>);
  const range = document.createRange();
  range.selectNodeContents(target);
  range.getClientRects = () => target.getClientRects();
  mustExist(window.getSelection()).addRange(range);
  fireEvent.contextMenu(target, { clientX: 20, clientY: 45 });
  expect(contextAnchor(panel)?.context).toEqual({
    href: target.getAttribute("href"),
    selection: "Zprávy",
  });
  vi.mocked(panel.matches).mockReturnValue(true);
  const move = vi.fn();
  panel.addEventListener("contextanchorchange", move);
  fireEvent.contextMenu(target, { clientX: 140, clientY: 90 });
  expect(contextAnchor(panel)).toMatchObject({ x: 140, y: 90 });
  expect(contextAnchor(panel)?.context.selection).toBeUndefined();
  expect(panel.showPopover).toHaveBeenCalledOnce();
  expect(move).toHaveBeenCalledOnce();
});

it.each([
  "blur",
  "pointercancel",
  "pointerdown",
  "keydown",
  "unmount",
  "release",
])("resolves a held context click on %s", (event) => {
  const { target, panel, unmount } = setup(<button type="button">Akce</button>, true);
  target.focus();
  fireEvent.contextMenu(target, { buttons: 2, clientX: 10, clientY: 25 });
  expect(contextAnchor(panel)).toBeUndefined();
  if (event === "unmount") unmount();
  else if (event !== "release") fireEvent(window, new Event(event));
  fireEvent.pointerUp(window);
  expect(panel.showPopover).toHaveBeenCalledTimes(event === "release" ? 1 : 0);
  if (event === "release") expect(releaseContext(panel)).toBe(target);
});

it.each([
  ["input", <input />],
  ["text", <textarea />],
  ["photo", <img alt="Profil" />],
  ["disabled", <button type="button" disabled />],
  ["nested", <div data-context-surface="" />],
  [
    "download",
    <a href="/export" download>
      Export
    </a>,
  ],
  ["email", <a href="mailto:test@example.test">Email</a>],
] as const)("leaves native actions available for %s", (_, child) => {
  const { target, panel } = setup(child);
  expect(fireEvent.contextMenu(target)).toBe(true);
  expect(panel.showPopover).not.toHaveBeenCalled();
});

it("respects shift override and invisible menu triggers", () => {
  const { target, panel } = setup();
  expect(fireEvent.contextMenu(target, { shiftKey: true })).toBe(true);
  vi.mocked(target.getClientRects).mockReturnValue(Object.assign([], { item: () => null }));
  expect(fireEvent.contextMenu(target)).toBe(true);
  expect(panel.showPopover).not.toHaveBeenCalled();
});
