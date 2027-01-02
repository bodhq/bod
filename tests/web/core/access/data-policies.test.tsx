import { zPolicyWrite } from "@bod/api-client/zod.gen";
import { DataPolicies } from "@core/system/components/DataPolicies";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { openActions, render } from "../../render";

const { load, save } = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("@core/system/api", () => ({
  systemQueries: { policies: () => ({ queryKey: ["policies"], queryFn: load, retry: false }) },
  useSystemActions: () => ({ policy: save }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const original = {
  dataset: "core.audit",
  purpose: "test",
  lawful_basis: "test",
  source: "source",
  recipients: ["test"],
  retention_rule: "base",
  retention_days: 90,
  configured: true,
  revision: "old",
};
const latest = { ...original, source: "remote", retention_days: 120, revision: "new" };
const submit = () => screen.getByRole<HTMLButtonElement>("button", { name: "Uložit" });

async function mount() {
  const client = new QueryClient();
  load.mockResolvedValueOnce([original]);
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <DataPolicies canManage />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Upravit pravidlo/ }));
  fireEvent.change(screen.getByLabelText(/Účel zpracování/), { target: { value: "local" } });
  return client;
}

it("keeps the policy draft on refetch failure and adopts independent changes without saving", async () => {
  const client = await mount();
  load.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([latest]);
  await act(() => client.refetchQueries());
  await screen.findByText(/Aktuální pravidlo nelze ověřit/);
  expect(screen.getByDisplayValue("local")).toBeVisible();
  expect(submit()).toBeDisabled();
  await act(() => client.refetchQueries());
  fireEvent.click(await screen.findByRole("button", { name: "Sloučit změny do návrhu" }));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("120")).toBeVisible();
  fireEvent.click(submit());
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      "core.audit",
      expect.objectContaining({
        purpose: "local",
        source: "remote",
        retention_days: 120,
        expected_revision: "new",
      }),
    ),
  );
});
it.each([
  true,
  false,
])("keeps the retention rule and duration together after a conflict (local: %s)", async (local) => {
  await mount();
  fireEvent.change(screen.getByLabelText(/Pravidlo uchování a jeho počátek/), {
    target: { value: "edited" },
  });
  load.mockResolvedValueOnce([latest]);
  save.mockRejectedValueOnce(
    Object.assign(new Error("conflict"), { reason: "stale_revision", status: 409 }),
  );
  fireEvent.click(submit());
  await screen.findByText(/Obě verze mění/);
  expect(submit()).toBeDisabled();
  fireEvent.click(
    screen.getByRole("button", { name: local ? /ponechat moje/ : /převzít hodnoty/ }),
  );
  expect(save).toHaveBeenCalledOnce();
  fireEvent.click(submit());
  await waitFor(() =>
    expect(save).toHaveBeenLastCalledWith(
      "core.audit",
      expect.objectContaining({
        retention_rule: local ? "edited" : "base",
        retention_days: local ? 90 : 120,
        expected_revision: "new",
        purpose: "local",
        source: "remote",
      }),
    ),
  );
});

it("offers read-only policy details without an editor to viewers", async () => {
  load.mockResolvedValueOnce([original]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <DataPolicies canManage={false} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const details = await screen.findByRole("button", { name: /Podrobnosti pravidla/ });
  expect(screen.queryByRole("button", { name: /Upravit pravidlo/ })).toBeNull();
  expect(screen.queryByText("source")).toBeNull();
  const preview = within(openActions(details));
  await preview.findByText("source");
  expect(preview.getByText("Pravidlo samo záznamy auditu nemaže")).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

it("uses the API duration and recipient bounds for the editor and its feedback", async () => {
  await mount();
  const field = screen.getByRole("spinbutton");
  const days = zPolicyWrite.shape.retention_days.unwrap().unwrap();
  const maximum = mustExist(days.maxValue);
  expect(field).toHaveAttribute("max", String(maximum));
  fireEvent.change(field, { target: { value: String(maximum + 1) } });
  expect(submit()).toBeDisabled();
  expect(screen.getByText(new RegExp(`do ${maximum}`))).toBeVisible();
  fireEvent.change(field, { target: { value: String(maximum) } });
  expect(submit()).toBeEnabled();
  const recipients = screen.getByLabelText(/^Příjemci/);
  const limit = mustExist(zPolicyWrite.shape.recipients.toJSONSchema().maxItems);
  const list = Array.from({ length: limit }, (_, i) => String(i)).join("\n");
  fireEvent.change(recipients, { target: { value: `${list}\nextra` } });
  expect(submit()).toBeDisabled();
  expect(screen.getByText(new RegExp(`až ${limit} příjemců`))).toBeVisible();
  fireEvent.change(recipients, { target: { value: list } });
  expect(submit()).toBeEnabled();
});
