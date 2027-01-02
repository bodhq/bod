import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { RecordScopeProvider } from "@core/records/scope";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { DelegationsView } from "@modules/classbook/delegations/views/DelegationsView";
import "@modules/classbook/i18n";
import { SnapshotsView } from "@modules/classbook/snapshots/views/SnapshotsView";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function mount(content: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  return render(content, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>
    ),
  });
}

function setup(manage = true) {
  useAuthStore.setState({
    user: {
      id: "staff",
      active_role: "admin",
      permissions: manage
        ? ["school.manage", "classbook.manage", "users.manage"]
        : ["classbook.manage"],
    } as User,
  });
  const calls: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/teaching-groups"))
      return Response.json(
        ["A", "B"].map((id) => ({ id, name: "Skupina " + id, school_year_id: "year" })),
      );
    if (!url.pathname.endsWith("/period-snapshots")) return Response.json([]);
    calls.push(req.clone());
    const group = url.searchParams.get("group_id") ?? (await req.json()).group_id;
    const time = "2024-02-29T10:00:00Z";
    const snapshot = {
      id: group,
      group_id: group,
      date_from: "2024-02-01",
      date_to: "2024-03-01",
      created_at: time,
      entries: [{ id: "entry", starts_at: time, topic: "Téma " + group, status: "draft" }],
    };
    return Response.json(req.method === "GET" ? [snapshot] : snapshot);
  });
  mount(
    <RecordScopeProvider
      value={{
        defaults: { school_year_id: "year" },
        interval: { start: "2024-02-01", end: "2024-02-29", label: "Únor" },
      }}
    >
      <SnapshotsView />
    </RecordScopeProvider>,
  );
  return calls;
}

it("does not fetch snapshots without access to the school directory", () => {
  const calls = setup(false);
  expect(screen.getByText(/Výběr vyžaduje přístup/)).toBeVisible();
  expect(calls).toEqual([]);
});

it("creates the snapshot for the new group through the last day of the leap month", async () => {
  const calls = setup();
  const create = screen.getByRole("button", { name: "Vytvořit snímek" });
  expect(create).toBeDisabled();
  const picker = await screen.findByRole("combobox", { name: /Výuková skupina/ });
  await chooseOption(picker, "Skupina A");
  await screen.findByRole("button", { name: /Prohlédnout snímek/ });
  await chooseOption(picker, "Skupina B");
  await waitFor(() =>
    expect(calls.some((req) => new URL(req.url).searchParams.get("group_id") === "B")).toBe(true),
  );
  fireEvent.click(create);
  fireEvent.click(await screen.findByRole("button", { name: "Uložit neměnný snímek" }));
  const detail = await screen.findByRole("dialog", { name: "Snímek zápisů" });
  expect(within(detail).getByText("Téma B")).toBeVisible();
  expect(detail).not.toHaveTextContent("Téma A");
  const writes = calls.filter((req) => req.method === "POST");
  expect(writes).toHaveLength(1);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    group_id: "B",
    date_from: "2024-02-01",
    date_to: "2024-03-01",
  });
});

function delegations(manage = true, readOnly = false) {
  const calls: Request[] = [];
  useAuthStore.setState({
    user: {
      id: "staff",
      active_role: "admin",
      permissions: manage ? ["classbook.manage", "school.manage"] : [],
    } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      calls.push(req.clone());
      return Response.json({ id: "saved" });
    }
    if (path.endsWith("/teacher-delegations/choices"))
      return Response.json({
        classes: [{ id: "a", name: "1.A" }],
        teachers: [{ id: "t", name: "Eva Nová", record_code: "EV" }],
      });
    if (!path.endsWith("/teacher-delegations")) return Response.json([]);
    const current = {
      id: "active",
      delegate_name: "Petr Malý",
      class_name: "1.A",
      revision: "r1",
      starts_at: "2026-09-10T08:00:00Z",
      ends_at: "2026-09-20T08:00:00Z",
      can_decide: true,
    };
    return Response.json([current, { ...current, id: "old", revoked_at: current.starts_at }]);
  });
  mount(<DelegationsView readOnly={readOnly} />);
  return calls;
}

it.each([
  [false, false],
  [true, true],
])("hides writes for manage=%s and readOnly=%s", async (manage, readOnly) => {
  const calls = delegations(manage, readOnly);
  await screen.findAllByText("Petr Malý");
  expect(screen.queryByText("Pověřit učitele")).toBeNull();
  expect(screen.queryByText("Odvolat pověření")).toBeNull();
  expect(calls).toEqual([]);
});

it("revokes only the active delegation with its reviewed revision", async () => {
  const calls = delegations();
  fireEvent.click(await screen.findByRole("button", { name: "Odvolat pověření" }));
  const detail = within(screen.getByRole("dialog"));
  expect(detail.getByText("Petr Malý")).toBeVisible();
  fireEvent.click(detail.getByRole("button", { name: "Odvolat pověření" }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(mustExist(calls[0]).url).toMatch(/teacher-delegations\/active\/revoke$/);
  expect(await mustExist(calls[0]).json()).toMatchObject({ expected_revision: "r1" });
});

it.each([
  "Zobrazovat důvody absence",
  "Rozhodovat o omluvenkách",
])("grants only %s", async (label) => {
  const calls = delegations();
  fireEvent.click(screen.getByRole("button", { name: "Pověřit učitele" }));
  const form = within(screen.getByRole("dialog"));
  await chooseOption(await form.findByRole("combobox", { name: /Třída/ }), "1.A");
  await chooseOption(form.getByRole("combobox", { name: /Pověřený učitel/ }), "Eva Nová (EV)");
  const submit = form.getByRole("button", { name: "Uložit pověření" });
  expect(submit).toBeDisabled();
  fireEvent.click(form.getByRole("switch", { name: label }));
  fireEvent.click(submit);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(await mustExist(calls[0]).json()).toMatchObject({
    class_id: "a",
    delegate_id: "t",
    can_view_reason: label.startsWith("Zobrazovat"),
    can_decide: label.startsWith("Rozhodovat"),
  });
});
