import { SessionFeedback } from "@core/auth/SessionFeedback";
import { useAuthStore } from "@core/auth/store";
import { CommandForm } from "@core/records/components/CommandForm";
import { Toaster } from "@core/ui/feedback/toast/Toaster";
import { toast } from "@core/ui/feedback/toast/toast";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { render } from "../../render";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("keeps concurrent feedback readable and preserves persistent errors until dismissed", async () => {
  render(
    <SessionFeedback>
      <Toaster />
    </SessionFeedback>,
  );
  act(() => {
    toast.success("Změny byly uloženy.", { duration: 500 });
    toast.error("Operace se nezdařila.", { duration: 0 });
  });
  expect(screen.getByRole("dialog", { name: "Změny byly uloženy." })).toHaveTextContent(
    "Změny byly uloženy.",
  );
  const error = screen.getByRole("alertdialog", { hidden: true });
  expect(error).toHaveTextContent("Operace se nezdařila.");
  await act(async () => {
    vi.advanceTimersByTime(501);
  });
  expect(screen.queryByRole("dialog", { name: "Změny byly uloženy." })).not.toBeInTheDocument();
  await act(async () => error.focus());
  await act(async () => {
    within(error).getByRole("button", { name: "Zavřít oznámení" }).click();
    vi.runOnlyPendingTimers();
  });
  expect(screen.queryByRole("alertdialog", { hidden: true })).not.toBeInTheDocument();
});

it("renews matching feedback and keeps different severities separate", async () => {
  render(
    <SessionFeedback>
      <Toaster />
    </SessionFeedback>,
  );
  act(() => {
    toast.success("Uloženo");
  });
  await act(async () => {
    vi.advanceTimersByTime(800);
    toast.success("Uloženo");
    toast.warning("Neúplné");
    toast.info("Informace");
  });
  expect(screen.getAllByText("Uloženo")).toHaveLength(1);
  expect(screen.getByRole("dialog", { name: "Neúplné" })).toHaveAttribute("data-type", "warning");
  expect(screen.getByRole("dialog", { name: "Informace" })).toHaveAccessibleDescription(
    "Informace",
  );
  await act(async () => {
    vi.advanceTimersByTime(4300);
  });
  expect(screen.getByText("Uloženo")).toBeInTheDocument();
  await act(async () => {
    vi.advanceTimersByTime(800);
  });
  expect(screen.queryByText("Uloženo")).not.toBeInTheDocument();
  expect(screen.getByText("Neúplné")).toBeInTheDocument();
});

it("clears even persistent notices when the session changes", async () => {
  render(
    <SessionFeedback>
      <Toaster />
    </SessionFeedback>,
  );
  act(() => {
    toast.error("Neúspěšná změna");
  });
  expect(screen.getByRole("alertdialog", { hidden: true })).toBeInTheDocument();
  await act(async () => {
    useAuthStore.getState().setSessionUser(null);
    vi.runOnlyPendingTimers();
  });
  expect(screen.queryByRole("alertdialog", { hidden: true })).not.toBeInTheDocument();
});

it.each([
  ["draft", "Koncept uložen."],
  [undefined, "Změna byla uložena."],
  [false, null],
] as const)("acknowledges a completed command once with feedback %s", async (feedback, message) => {
  const submit = vi.fn().mockRejectedValueOnce(new Error("Neuloženo")).mockResolvedValueOnce({});
  render(
    <ConfirmProvider>
      <CommandForm
        title="Záznam"
        values={{}}
        onSubmit={submit}
        submitLabel="Potvrdit"
        feedback={feedback}
        onClose={vi.fn()}
      />
      <Toaster />
    </ConfirmProvider>,
  );
  const button = screen.getByRole("button", { name: "Potvrdit" });
  await act(async () => button.click());
  expect(screen.getByText("Neuloženo")).toBeInTheDocument();
  expect(document.querySelector(".ui-toast")).toBeNull();
  await act(async () => button.click());
  if (message) expect(screen.getAllByText(message)).toHaveLength(1);
  else expect(document.querySelector(".ui-toast")).toBeNull();
});

it("does not show a late acknowledgement to another session", async () => {
  let complete = () => {};
  const pending = new Promise<void>((resolve) => {
    complete = resolve;
  });
  render(
    <SessionFeedback>
      <ConfirmProvider>
        <CommandForm
          title="Záznam"
          values={{}}
          onSubmit={() => pending}
          feedback="draft"
          submitLabel="Uložit"
          onClose={vi.fn()}
        />
        <Toaster />
      </ConfirmProvider>
    </SessionFeedback>,
  );
  await act(async () => screen.getByRole("button", { name: "Uložit" }).click());
  act(() => useAuthStore.getState().setSessionUser(null));
  await act(async () => {
    complete();
    await pending;
  });
  expect(document.querySelector(".ui-toast")).toBeNull();
});
