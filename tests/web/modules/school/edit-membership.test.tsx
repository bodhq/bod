import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { EditMembership } from "@modules/school/groups/components/EditMembership";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

vi.mock("@modules/school/groups/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@modules/school/groups/api")>()),
  membershipPreview: vi.fn(),
  useMembershipChange: () => vi.fn(),
}));

afterEach(cleanup);

it("keeps the membership dialog stable and finds a student by the complete record code", async () => {
  const roster = new Map(
    Array.from({ length: 14 }, (_, i) => {
      const id = String(i);
      const identifier = `P-${id.padEnd(32, "a")}`;
      return [id, { id, identifier, name: "Jan Novák", active: true }] as const;
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <EditMembership
          group="A"
          name="Výběrová skupina"
          context={{
            groups: [],
            memberships: [],
            enrollments: [],
            from: "2026-09-01",
            to: "2027-09-01",
            membershipAvailable: true,
          }}
          students={{ allowed: true, ready: true, error: undefined, retry: vi.fn(), roster }}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Upravit členství" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.style.height).toBe("");
  const code = roster.get("13")?.identifier ?? "";
  const search = within(dialog).getByRole("searchbox");
  fireEvent.change(search, { target: { value: code } });
  expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
  expect(dialog.textContent).toContain(code.slice(0, 8));
  expect(dialog.textContent).not.toContain(code);
});
