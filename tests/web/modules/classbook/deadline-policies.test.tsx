import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { addDays, today } from "@core/time/school";
import "@modules/classbook/i18n";
import { DeadlinePoliciesButton } from "@modules/classbook/policies/components/DeadlinePolicies";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const revision = "a".repeat(64);
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

function login(...permissions: string[]) {
  useAuthStore.getState().setSessionUser({ id: "staff", permissions } as User);
}

function setup(permissions = ["classbook.manage"], empty = false) {
  login(...permissions);
  const writes: Request[] = [];
  const data = {
    revision,
    current_timezone: "Europe/Prague",
    policies: empty
      ? []
      : [0, 3].map((offset) => ({
          id: String(offset),
          version: 1,
          effective_from: addDays(today(), offset),
          enabled: !offset,
          submission_days: 5,
          reminder_days_before: 2,
          escalation_days_after: 1,
          timezone: "Europe/Prague",
        })),
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET") return Response.json(data);
    writes.push(req.clone());
    return Response.json(await req.json());
  });
  let client!: QueryClient;
  function View() {
    client = useQueryClient();
    return <DeadlinePoliciesButton />;
  }
  mountWorkspace(<View />);
  const button = screen.queryByRole("button", { name: "Lhůty omlouvání" });
  if (button) fireEvent.click(button);
  return { writes, client, data };
}

async function edit() {
  fireEvent.click(await screen.findByRole("button", { name: "Nastavit nové pravidlo" }));
  return screen.getByRole("button", { name: "Uložit" });
}

it("does not fetch policies without access", () => {
  const { client } = setup([]);
  expect(screen.queryByRole("button")).toBeNull();
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it("shows current and scheduled policies read-only to excuse reviewers", async () => {
  setup(["attendance.excuse"]);
  expect(await screen.findByText("Naplánované pravidlo")).toBeVisible();
  expect(screen.getByText("Lhůta: 5 kalendářních dnů")).toBeVisible();
  expect(screen.queryByText("Nastavit nové pravidlo")).toBeNull();
});

it("checks reminder against duration and writes optional fields including zero", async () => {
  const { writes } = setup(undefined, true);
  expect(await screen.findByText("Lhůta omlouvání zatím není nastavena")).toBeVisible();
  const save = await edit();
  const set = (name: RegExp, value: string) =>
    fireEvent.change(screen.getByRole("spinbutton", { name }), { target: { value } });
  expect(save).toBeDisabled();
  set(/Lhůta pro/, "3");
  set(/Připomenout/, "4");
  expect(save).toBeDisabled();
  set(/Připomenout/, "0");
  set(/Předat/, "366");
  expect(save).toBeDisabled();
  set(/Předat/, "365");
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: revision,
    effective_from: today(),
    enabled: true,
    submission_days: 3,
    reminder_days_before: 0,
    escalation_days_after: 365,
  });
});

it("disables from tomorrow without resubmitting hidden values", async () => {
  const { writes } = setup();
  const save = await edit();
  fireEvent.click(screen.getByRole("switch"));
  expect(screen.queryByRole("spinbutton")).toBeNull();
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: revision,
    effective_from: addDays(today(), 1),
    enabled: false,
    submission_days: 0,
    reminder_days_before: null,
    escalation_days_after: null,
  });
});

it("drops the editor when permission falls back to read only", async () => {
  setup();
  await edit();
  act(() => login("attendance.excuse"));
  expect(screen.queryByRole("button", { name: "Uložit" })).toBeNull();
});

it("never silently adopts a new revision for an open draft", async () => {
  const { client, data } = setup();
  const save = await edit();
  fireEvent.change(screen.getByRole("spinbutton", { name: /Lhůta pro/ }), {
    target: { value: "7" },
  });
  expect(save).toBeEnabled();
  act(() =>
    client.setQueriesData({ queryKey: ["classbook"] }, { ...data, revision: "b".repeat(64) }),
  );
  await waitFor(() => expect(save).toBeDisabled());
  expect(screen.getByText(/Podklady se mezitím změnily/)).toBeVisible();
  expect(screen.getByDisplayValue("7")).toBeVisible();
});
