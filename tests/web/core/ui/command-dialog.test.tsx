import { CommandForm } from "@core/records/components/CommandForm";
import { TaskPage } from "@core/ui/layout/TaskPage";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { Dialog } from "@core/ui/overlays/Dialog";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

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
