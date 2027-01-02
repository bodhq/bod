import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ObligationsView } from "@modules/school/administration/obligations/views/ObligationsView";
import "@modules/school/i18n";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseRange } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const row = {
  id: "report",
  code: "R1",
  title: "Výkaz školy",
  status: "submitted",
  source_reference: "Pokyn",
  owner_user_id: "former",
  deadline: "2027-01-05",
  period_from: "2026-12-01",
  period_to: "2027-01-01",
  revision: "a".repeat(64),
};

function setup(rows: (typeof row)[]) {
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  const writes: Request[] = [];
  useAuthStore.getState().setSessionUser({
    id: "staff",
    username: "admin",
    permissions: ["school.manage", "users.manage"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    const url = new URL(req.url);
    return Response.json(
      url.pathname.endsWith("/obligations") && url.searchParams.get("institution_id") === "school"
        ? rows
        : [],
    );
  });
  mount(<ObligationsView institution="school" />);
  return writes;
}

function form() {
  const dialog = within(screen.getByRole("dialog"));
  const fill = (name: RegExp, value: string) =>
    fireEvent.change(dialog.getByRole("textbox", { name }), { target: { value } });
  return { dialog, fill, save: dialog.getByRole("button", { name: "Uložit" }) };
}

it("creates a school obligation for the selected inclusive month", async () => {
  const writes = setup([]);
  await screen.findByText("Žádné evidované povinnosti");
  fireEvent.click(screen.getByRole("button", { name: "Přidat povinnost" }));
  const { dialog, fill, save } = form();
  fill(/^Název/, "  Výkaz školy  ");
  fill(/^Kód povinnosti/, " R1 ");
  fill(/^Zdroj/, " Pokyn ");
  expect(save).toBeDisabled();
  await chooseRange(dialog.getByRole("button", { name: /^Období/ }), "2026-12-01", "2026-12-31");
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("POST");
  expect(await mustExist(writes[0]).json()).toMatchObject({
    institution_id: "school",
    owner_user_id: "staff",
    title: row.title,
    code: row.code,
    source_reference: row.source_reference,
    period_from: row.period_from,
    period_to: row.period_to,
  });
});

it.each([
  "submitted",
  "accepted",
])("requires proof and reason for %s without replacing the recorded owner", async (status) => {
  const writes = setup([{ ...row, status }]);
  fireEvent.click(await screen.findByRole("button", { name: "Upravit povinnost" }));
  const { fill, save } = form();
  fill(/^Doklad/, "  ");
  fill(/^Důvod/, "  Doplnění  ");
  expect(save).toBeDisabled();
  fill(/^Doklad/, "  Archiv  ");
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("PATCH");
  expect(mustExist(writes[0]).url).toMatch(/obligations\/report$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    status,
    owner_user_id: "former",
    evidence_reference: "Archiv",
    reason: "Doplnění",
    expected_revision: row.revision,
    period_to: row.period_to,
    deadline: row.deadline,
  });
});
