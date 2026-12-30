import { CommandForm } from "@core/records/components/CommandForm";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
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
        presentation="dialog"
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
  const form = within(dialog);
  expect(form.getByText("První krok")).toBeTruthy();
  const next = dialog.querySelector("button[type=submit]");
  if (!next) throw new Error("Missing next step");
  fireEvent.click(next);
  expect(await form.findByText("Druhý krok")).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(form.getByRole("button", { name: "Dokončit" }));
  expect(submit).toHaveBeenCalledTimes(1);
});
