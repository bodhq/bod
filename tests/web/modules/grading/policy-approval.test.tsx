import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/grading/i18n";
import { Approval } from "@modules/grading/policies/components/Approval";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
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
