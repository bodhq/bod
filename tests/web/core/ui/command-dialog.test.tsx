import { CommandForm } from "@core/records/components/CommandForm";
import { TaskPage } from "@core/ui/layout/TaskPage";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { Dialog } from "@core/ui/overlays/Dialog";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

it("keeps a multi-step command in the same dialog until submission", async () => {
  const submit = vi.fn(async () => undefined);
  render(
    <ConfirmProvider>
      <CommandForm
        title="Zadat úkol"
        values={{}}
        onSubmit={submit}
        onClose={vi.fn()}
        submitLabel="Dokončit"
        steps={[
          { title: "Zadání", complete: true, content: <p>První krok</p> },
          { title: "Kontrola", complete: true, content: <p>Druhý krok</p> },
        ]}
      />
    </ConfirmProvider>,
  );
  const dialog = screen.getByRole("dialog");
  expect(dialog.style.height).toBe("");
  const form = within(dialog);
  expect(form.getByText("První krok")).toBeTruthy();
  const next = dialog.querySelector("button[type=submit]");
  if (!next) throw new Error("Missing next step");
  const body = dialog.querySelector(".dialog-content");
  if (!body) throw new Error("Missing dialog content");
  body.scrollTop = 128;
  fireEvent.click(next);
  expect(body.scrollTop).toBe(0);
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(await form.findByText("Druhý krok")).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(form.getByRole("button", { name: "Dokončit" }));
  expect(submit).toHaveBeenCalledTimes(1);
});

it("opens a workspace above the original selection and closes on Escape", () => {
  const close = vi.fn();
  render(
    <>
      <input aria-label="Filtr" defaultValue="1.A" />
      <TaskPage title="Import" onClose={close}>
        <p>Výběr dat</p>
      </TaskPage>
    </>,
  );
  const dialog = screen.getByRole("dialog", { name: "Import" });
  expect(dialog.contains(screen.getByDisplayValue("1.A"))).toBe(false);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(1);
});

it("guards Escape after an inline command replaces a loading state", () => {
  const close = vi.fn();
  const closeRef = { current: null as (() => void) | null };
  const view = (ready: boolean) => (
    <ConfirmProvider>
      <Dialog open title="Formulář" onClose={() => (closeRef.current ?? close)()}>
        {ready ? (
          <CommandForm
            presentation="inline"
            title="Odpovědi"
            values={null}
            hasPendingChanges
            closeRef={closeRef}
            onClose={close}
            onSubmit={vi.fn()}
            submitLabel="Odeslat"
          />
        ) : (
          <p>Načítání</p>
        )}
      </Dialog>
    </ConfirmProvider>
  );
  const { rerender } = render(view(false));
  const dialog = screen.getByRole("dialog");
  rerender(view(true));
  expect(screen.getByRole("dialog")).toBe(dialog);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(document.querySelectorAll("dialog[open]")).toHaveLength(2);
});

it("loops focus around enabled controls and keeps an empty dialog focused", () => {
  const view = (empty: boolean) => (
    <Dialog open title="Úprava" onClose={vi.fn()}>
      {!empty && (
        <>
          <button type="button">První</button>
          <input aria-label="Název" />
          <button type="button" disabled>
            Odeslat
          </button>
        </>
      )}
    </Dialog>
  );
  const { rerender } = render(view(false));
  const dialog = screen.getByRole("dialog");
  for (const control of dialog.querySelectorAll("button,input"))
    Object.defineProperty(control, "getClientRects", { value: () => [new DOMRect(5, 5, 40, 40)] });
  const first = screen.getByText("První");
  const last = screen.getByRole("textbox");
  first.focus();
  fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
  expect(last).toHaveFocus();
  fireEvent.keyDown(last, { key: "Tab" });
  expect(first).toHaveFocus();
  rerender(view(true));
  expect(fireEvent.keyDown(dialog, { key: "Tab" })).toBe(false);
});

it.each([
  "standard",
  "viewer",
] as const)("dismisses %s only on a complete backdrop press", (size) => {
  const close = vi.fn();
  const view = (busy: boolean) => (
    <Dialog open title="Náhled" size={size} busy={busy} onClose={close}>
      <div data-viewer-space="">
        <button type="button">Uvnitř</button>
      </div>
    </Dialog>
  );
  const { rerender } = render(view(false));
  const dialog = screen.getByRole("dialog");
  const inside = screen.getByText("Uvnitř");
  const backdrop = size === "viewer" ? mustExist(inside.parentElement) : dialog;
  const outside = { clientX: 2, clientY: 2, isPrimary: true, button: 0 };
  dialog.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100);
  fireEvent.pointerDown(inside, outside);
  fireEvent.click(backdrop, outside);
  fireEvent.pointerDown(backdrop, outside);
  fireEvent.pointerCancel(backdrop);
  fireEvent.click(backdrop, outside);
  fireEvent.pointerDown(backdrop, outside);
  fireEvent.click(inside, outside);
  expect(close).not.toHaveBeenCalled();
  fireEvent.pointerDown(backdrop, outside);
  fireEvent.click(backdrop, outside);
  expect(close).toHaveBeenCalledOnce();
  rerender(view(true));
  fireEvent.pointerDown(backdrop, outside);
  fireEvent.click(backdrop, outside);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});

it("adapts to the virtual keyboard without treating pinch zoom as keyboard input", async () => {
  const viewport = Object.assign(new EventTarget(), { height: 300, offsetTop: 16, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  try {
    render(
      <Dialog open title="Zpráva" onClose={vi.fn()}>
        <input aria-label="Text" />
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-constrained");
    expect(dialog.style.getPropertyValue("--dialog-height")).toBe("300px");
    expect(dialog.style.getPropertyValue("--dialog-top")).toBe("16px");
    viewport.scale = 2;
    viewport.dispatchEvent(new Event("resize"));
    await waitFor(() => expect(dialog).not.toHaveAttribute("data-constrained"));
  } finally {
    vi.unstubAllGlobals();
  }
});
