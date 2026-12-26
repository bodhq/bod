import type { RegistryStudentRead } from "@bod/api-client";

import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/school/i18n";
import { AccountRepair } from "@modules/school/registry/students/components/AccountRepair";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { preview, repair } = vi.hoisted(() => ({ preview: vi.fn(), repair: vi.fn() }));
vi.mock("@modules/school/registry/api", () => ({
  previewRepair: preview,
  useRegistryActions: () => ({ checkSession: vi.fn(), repair }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  true,
  false,
])("requires a fresh preview after an account repair conflict (allowed: %s)", async (allowed) => {
  const row = {
    id: "record",
    person_id: "person",
    first_name: "Test",
    last_name: "Žák",
    link_state: "unconfirmed",
  } as RegistryStudentRead;
  const plan = {
    confirmation_available: true,
    source: { enrollments: 1, memberships: 0, study_events: 0, reports: 0, family_links: 0 },
  };
  preview.mockResolvedValueOnce({ ...plan, preview_revision: "old" }).mockResolvedValueOnce({
    ...plan,
    preview_revision: "new",
    confirmation_available: allowed,
    reason: allowed ? null : "registry_repair_target_conflict",
  });
  repair
    .mockRejectedValueOnce(
      Object.assign(new Error("Konflikt"), {
        status: 409,
        code: "RESOURCE_CONFLICT",
        reason: "stale_revision",
      }),
    )
    .mockResolvedValueOnce({});
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <AccountRepair row={row} onClose={close} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByRole("textbox", { name: /Důvod změny/ }), {
    target: { value: "Ověřeno" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Pokračovat" }));
  const submit = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: "Opravit odkaz v matrice" });
  await screen.findByText("Ověřeno");
  fireEvent.click(submit());
  await screen.findByText("Konflikt");
  expect(submit().disabled).toBe(true);
  expect(repair).toHaveBeenCalledWith(
    "record",
    expect.objectContaining({ expected_revision: "old" }),
  );
  expect(screen.queryByText("Ověřeno")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Obnovit náhled" }));
  await screen.findByText("Ověřeno");
  expect(screen.queryByText("Konflikt")).toBeNull();
  expect(repair).toHaveBeenCalledTimes(1);
  if (!allowed) {
    expect(screen.getByText(/Nejdřív vyřešte rozporné vazby/)).toBeTruthy();
    expect(submit().disabled).toBe(true);
    const form = submit().form;
    if (!form) throw new Error("Missing repair form");
    fireEvent.submit(form);
    expect(repair).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    return;
  }
  fireEvent.click(submit());
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(repair).toHaveBeenLastCalledWith(
    "record",
    expect.objectContaining({ expected_revision: "new", reason: "Ověřeno" }),
  );
});
