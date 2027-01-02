import type { RenderOptions } from "@testing-library/react";
import type { ReactNode } from "react";

import { BrowserRouter } from "@core/routing";
import { fireEvent, render as renderUI, screen } from "@testing-library/react";
import { Fragment } from "react";

/** Unit screens use the same routing context as the application host. */
export function render(ui: ReactNode, options?: RenderOptions) {
  const Wrapper = options?.wrapper ?? Fragment;
  return renderUI(ui, {
    ...options,
    wrapper: ({ children }) => (
      <BrowserRouter>
        <Wrapper>{children}</Wrapper>
      </BrowserRouter>
    ),
  });
}

// jsdom neotevre popover po kliknuti na prirazene tlacitko
export function openActions(trigger: HTMLElement) {
  const panel = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
  if (!panel?.hasAttribute("popover")) throw new Error("Missing action popover");
  const toggle = (newState: string) =>
    fireEvent(panel, Object.assign(new Event("toggle"), { newState }));
  Object.defineProperty(panel, "hidePopover", {
    value: () => toggle("closed"),
    configurable: true,
  });
  fireEvent.click(trigger);
  toggle("open");
  return panel;
}

// ovlada skutecny seznam, ne skryte formularove pole knihovny
export async function chooseOption(control: HTMLElement, name: string | RegExp) {
  fireEvent.keyDown(control, { key: "ArrowDown" });
  const option = await screen.findByRole("option", { name });
  fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 });
  fireEvent.click(option);
}

async function calendarDay(value: string) {
  const visible = document.querySelector<HTMLButtonElement>(
    `button[data-date="${value}"]:not(:disabled)`,
  );
  if (visible) {
    fireEvent.click(visible);
    return;
  }
  const date = new Date(`${value}T12:00:00`);
  await chooseOption(screen.getByRole("combobox", { name: "Rok" }), String(date.getFullYear()));
  await chooseOption(
    screen.getByRole("combobox", { name: "Měsíc" }),
    date.toLocaleDateString("cs-CZ", { month: "long" }),
  );
  const day = document.querySelector<HTMLButtonElement>(`button[data-date="${value}"]`);
  if (!day) throw new Error(`Calendar day ${value} is unavailable.`);
  fireEvent.click(day);
}

export async function chooseDate(control: HTMLElement, value: string) {
  fireEvent.click(control);
  await calendarDay(value);
  fireEvent.click(screen.getByRole("button", { name: "Použít datum" }));
}

export async function chooseRange(control: HTMLElement, from: string, to: string) {
  fireEvent.click(control);
  await calendarDay(from);
  await calendarDay(to);
  fireEvent.click(screen.getByRole("button", { name: "Použít období" }));
}
