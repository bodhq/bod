import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/grading/i18n";
import { Approval } from "@modules/grading/policies/components/Approval";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const preview = vi.fn();
vi.mock("@modules/grading/policies/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@modules/grading/policies/api")>()),
  policyQueries: { preview: () => ({ queryKey: ["preview"], queryFn: preview }) },
  usePolicyActions: () => ({}),
}));
afterEach(cleanup);

it.each([true, false])("ponechá dialog při načtení návrhu se schválením %s", async (available) => {
  const request = Promise.withResolvers<unknown>();
  preview.mockReturnValueOnce(request.promise);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <Approval id="draft" onClose={vi.fn()} onSaved={vi.fn()} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const dialog = screen.getByRole("dialog");
  request.resolve({
    revision: 1,
    confirmation_available: available,
    blockers: [],
    snapshot: { draft: { title: "Pravidla matematiky" } },
  });
  await screen.findByText("Pravidla matematiky");
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(Boolean(screen.queryByRole("button", { name: "Schválit pravidla" }))).toBe(available);
});

// A shorter school contract must change validation and its explanation together.
vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const schemas = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  const { zApprovePolicy, zClassificationIntent } = schemas;
  return {
    ...schemas,
    zApprovePolicy: zApprovePolicy.extend({
      classification_values: zApprovePolicy.shape.classification_values.unwrap().max(2).optional(),
      reason: zApprovePolicy.shape.reason.max(17),
    }),
    zClassificationIntent: zClassificationIntent.extend({
      value: zClassificationIntent.shape.value.max(4),
    }),
  };
});

it("uses the contract for approval text, scale size and mark length", async () => {
  preview.mockResolvedValueOnce({
    revision: 2,
    confirmation_available: true,
    blockers: [],
    snapshot: { draft: { title: "Zkouška" } },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <Approval id="small" onClose={vi.fn()} onSaved={vi.fn()} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const reason = await screen.findByLabelText(/Důvod schválení/);
  expect(reason).toHaveAttribute("maxlength", "17");
  fireEvent.change(reason, { target: { value: "Ověřeno" } });
  const scale = screen.getByLabelText(/Možné výsledky klasifikace/);
  const submit = screen.getByRole("button", { name: "Schválit pravidla" });
  expect(screen.getByText(/1 až 2 různých hodnot, každou nejvýše na 4 znak/)).toBeVisible();
  for (const value of ["A\nB\nC", "ABCDE", "A\nA"]) {
    fireEvent.change(scale, { target: { value } });
    expect(submit).toBeDisabled();
  }
  fireEvent.change(scale, { target: { value: "ABCD\nEFGH" } });
  expect(submit).toBeEnabled();
  expect(screen.queryByRole("alert")).toBeNull();
});
