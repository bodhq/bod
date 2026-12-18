import { Toaster } from "@core/ui/feedback/toast/Toaster";
import { toast } from "@core/ui/feedback/toast/toast";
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
  render(<Toaster />);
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
