import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/school/i18n";
import {
  Invitation,
  IssueAccounts,
} from "@modules/school/registry/students/components/IssueAccounts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const { preview, issue, handoff, revoke } = vi.hoisted(() => ({
  revoke: vi.fn(),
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
        revision: "invite-2",
        delivery_method: "handoff",
        expires_at: new Date(Date.now() + 120000).toISOString(),
      }),
    }),
  },
  useRegistryActions: () => ({ checkSession: vi.fn(), issue, revoke }),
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

function mount(invitation = false, reactivate = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        {invitation ? (
          <Invitation id="invite" onClose={vi.fn()} />
        ) : (
          <IssueAccounts
            recipients={[{ ...recipient, username: reactivate ? recipient.username : undefined }]}
            reactivate={reactivate}
            onClose={vi.fn()}
          />
        )}
      </ConfirmProvider>
    </QueryClientProvider>,
  );
}

const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const row = { person_id: "person", username: "test.zak", existing_account: true, conflicts: [] };
const reissue = { ...row, status: "reissue", delivery_method: "handoff", validity_minutes: 15 };
it.each([
  { ...reissue, status: "invite" },
  { ...reissue, status: "already_issued" },
  { ...reissue, delivery_method: "email" },
  { ...reissue, validity_minutes: 0 },
  { ...row, status: "reissue" },
])("rejects mismatched invitation metadata %#", async (result) => {
  preview.mockResolvedValue({ confirmation_available: true, revision: "one", rows: [result] });
  mount();
  await click("Zkontrolovat přístupy");
  await screen.findByText(/Podklady se změnily/);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(issue).not.toHaveBeenCalled();
});
it("binds recipient verification to a single review and drops a rejected revision", async () => {
  preview.mockResolvedValue({ confirmation_available: true, revision: "one", rows: [reissue] });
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

it.each([
  ["username_taken", /Toto jméno/],
  ["role_not_delegable", /Nelze přidělit/],
  ["credential_encryption_unavailable", /nastavit šifrování/],
  ["email_delivery_unavailable", /Chybí e-mail/],
  ["unknown", /Podklady se změnily/],
] as const)("blocks issuance when the preview reports %s", async (conflict, message) => {
  preview.mockResolvedValue({
    confirmation_available: true,
    revision: "bad",
    rows: [{ ...row, existing_account: false, conflicts: [conflict] }],
  });
  mount(false, false);
  await click("Zkontrolovat přístupy");
  await screen.findByText(message);
  expect(screen.queryByText("Vytvořit účty a pozvánky")).toBeNull();
  expect(issue).not.toHaveBeenCalled();
});

it("issues only the corrected login with its reviewed delivery and revision", async () => {
  preview.mockResolvedValue({
    confirmation_available: true,
    revision: "fixed",
    rows: [{ ...row, existing_account: false, username: "test.zak2" }],
  });
  issue.mockResolvedValue({ people: [{ ...row, username: "test.zak2" }] });
  mount(false, false);
  fireEvent.change(screen.getByDisplayValue("test.zak"), { target: { value: "Test.Zak2" } });
  fireEvent.click(screen.getByText("E-mailem"));
  await click("Zkontrolovat přístupy");
  await click("Vytvořit účty a pozvánky");
  await screen.findByText(/Pozvánky jsou připravené/);
  const people = [
    {
      person_id: "person",
      username: "test.zak2",
      role_codes: ["student"],
      delivery_method: "email",
    },
  ];
  expect(preview).toHaveBeenCalledWith({ people });
  expect(issue).toHaveBeenCalledWith({ people, expected_revision: "fixed" });
  expect(handoff).not.toHaveBeenCalled();
});

it("reveals a reissued invitation on demand and hides its token before revocation", async () => {
  preview.mockResolvedValue({ confirmation_available: true, revision: "one", rows: [row] });
  issue.mockResolvedValue({ people: [{ ...row, invitation_id: "second" }] });
  handoff.mockResolvedValue(code);
  mount();
  await click("Zkontrolovat přístupy");
  fireEvent.click(await screen.findByRole("checkbox"));
  await click("Vydat novou pozvánku");
  await click("Pozvánka");
  expect(handoff).not.toHaveBeenCalled();
  await click("Zobrazit kód");
  fireEvent.focus(await screen.findByDisplayValue(code.token));
  await click("Odvolat pozvánku");
  expect(revoke).not.toHaveBeenCalled();
  fireEvent.click(mustExist(screen.getAllByRole("button", { name: "Odvolat pozvánku" }).at(-1)));
  await waitFor(() =>
    expect(revoke).toHaveBeenCalledWith("second", { expected_revision: "invite-2" }),
  );
  expect(screen.queryByDisplayValue(code.token)).toBeNull();
});
