import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { Closure } from "@modules/grading/classification/components/Closure";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const preview = vi.fn();
vi.mock("@modules/grading/classification/api", () => ({
  classificationQueries: {
    closurePreview: () => ({ queryKey: ["preview"], queryFn: preview, retry: false }),
  },
  useClassificationActions: () => ({}),
}));
afterEach(cleanup);

it("zachová důvod při chybě kontroly a vyžádá platný náhled před uzavřením", async () => {
  const valid = { confirmation_available: true, decision_ids: [], student_ids: [], issues: [] };
  preview
    .mockResolvedValueOnce(valid)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(valid);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <Closure
          scope={{
            group_id: "a",
            subject_id: "m",
            period_from: "2026-09-01",
            period_to: "2027-01-31",
          }}
          names={new Map()}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const dialog = screen.getByRole("dialog");
  const field = await screen.findByRole("textbox");
  expect(screen.getByRole("dialog")).toBe(dialog);
  fireEvent.change(field, { target: { value: "Pololetí" } });
  const submit = screen.getByRole("button", { name: "Uzavřít klasifikaci skupiny" });
  expect(submit).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Zkontrolovat znovu" }));
  const retry = await screen.findByRole("button", { name: "Zkusit znovu" });
  expect(submit).toBeDisabled();
  expect(screen.getByRole("textbox")).toHaveValue("Pololetí");
  fireEvent.click(retry);
  await waitFor(() => expect(submit).toBeEnabled());
  expect(screen.getByRole("textbox")).toHaveValue("Pololetí");
});
