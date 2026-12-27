import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/school/i18n";
import {
  Invitation,
  IssueAccounts,
} from "@modules/school/registry/students/components/IssueAccounts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { preview, issue, handoff } = vi.hoisted(() => ({
  preview: vi.fn(),
  issue: vi.fn(),
  handoff: vi.fn(),
}));
vi.mock("@modules/school/registry/api", () => ({
  previewStudentAccounts: preview,
  invitationHandoff: handoff,
  registryQueries: {
    invitation: (id: string) => ({
      queryKey: ["invitation", id],
      queryFn: async () => ({
        status: "pending",
        delivery_method: "handoff",
        expires_at: new Date(Date.now() + 120000).toISOString(),
      }),
    }),
  },
  useRegistryActions: () => ({ checkSession: vi.fn(), issue }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const recipient = {
  person_id: "person",
  first_name: "Test",
  last_name: "Žák",
  username: "test.zak",
};

function mount(invitation = false) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        {invitation ? (
          <Invitation id="invite" onClose={vi.fn()} />
        ) : (
          <IssueAccounts recipients={[recipient]} reactivate onClose={vi.fn()} />
        )}
      </ConfirmProvider>
    </QueryClientProvider>,
  );
}

const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const row = { person_id: "person", username: "test.zak", existing_account: true, conflicts: [] };
it("binds recipient verification to a single review and drops a rejected revision", async () => {
  preview.mockResolvedValue({ confirmation_available: true, revision: "one", rows: [row] });
  issue.mockRejectedValueOnce(Object.assign(new Error("Konflikt"), { status: 409 }));
  mount();
  await click("Zkontrolovat přístupy");
  fireEvent.click(await screen.findByRole("checkbox"));
  await click("Zpět");
  await click("Zkontrolovat přístupy");
  const check = await screen.findByRole<HTMLInputElement>("checkbox");
  expect(check.checked).toBe(false);
  fireEvent.click(check);
  await click("Vydat novou pozvánku");
  await screen.findByText("Konflikt");
  await click("Zkontrolovat přístupy");
  expect((await screen.findByRole<HTMLInputElement>("checkbox")).checked).toBe(false);
  expect(screen.queryByText("Konflikt")).toBeNull();
  expect(issue).toHaveBeenCalledOnce();
});
it("blocks a review for another recipient", async () => {
  preview.mockResolvedValue({
    confirmation_available: true,
    revision: "one",
    rows: [{ ...row, person_id: "other" }],
  });
  mount();
  await click("Zkontrolovat přístupy");
  await screen.findByText(/Podklady se změnily/);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(issue).not.toHaveBeenCalled();
});
const code = { token: "synthetic-code", expires_at: new Date(Date.now() + 120000).toISOString() };
it("hides a displayed code and discards a late response when the page is hidden", async () => {
  const visible = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  handoff.mockResolvedValueOnce(code);
  mount(true);
  await click("Zobrazit kód");
  await screen.findByDisplayValue(code.token);
  visible.mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.queryByDisplayValue(code.token)).toBeNull();
  visible.mockReturnValue(false);
  let resolve!: (value: typeof code) => void;
  handoff.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  await click("Zobrazit kód");
  await waitFor(() => expect(handoff).toHaveBeenCalledTimes(2));
  fireEvent(window, new Event("pagehide"));
  await act(async () => resolve(code));
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Zobrazit kód" }).disabled).toBe(
      false,
    ),
  );
  expect(screen.queryByDisplayValue(code.token)).toBeNull();
});

it("never displays a code returned after expiration", async () => {
  handoff.mockResolvedValueOnce({ ...code, expires_at: new Date(0).toISOString() });
  mount(true);
  await click("Zobrazit kód");
  await screen.findByText("Platnost pozvánky vypršela.");
  expect(screen.queryByDisplayValue(code.token)).toBeNull();
});
