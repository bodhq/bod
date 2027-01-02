import type { ImportPreview } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { RecordScopeProvider } from "@core/records/scope";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/school/i18n";
import { importPageSize } from "@modules/school/student-import/api";
import { ImportChanges } from "@modules/school/student-import/components/ImportChanges";
import { useStudentImport } from "@modules/school/student-import/hooks/useStudentImport";
import { StudentImportPage } from "@modules/school/student-import/views/StudentImport";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const id = crypto.randomUUID();
const classId = crypto.randomUUID();
const csv = "external_id;username;first_name;last_name\np;novak;Jan;Novák";
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

async function school(registry = false) {
  const state: ImportPreview = {
    id,
    can_confirm: true,
    revision: "r1",
    status: "preview",
    total_rows: 1,
    create_account_count: 1,
    issues: [],
    expires_at: new Date(Date.now() + 600000).toISOString(),
  };
  const previews: unknown[] = [];
  const writes: unknown[] = [];
  const confirm = vi.fn(() => Response.json({ plan_id: id, status: "completed", rows: [] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1/school/", "");
    if (path === "classes")
      return Response.json([
        { id: classId, name: "1.A", school_year_id: "now" },
        { id: "past", name: "1.A", school_year_id: "past" },
      ]);
    if (path === "imports/csv-previews" || path === "imports/previews") {
      previews.push(await req.json());
      return Response.json(state);
    }
    if (path === "imports/" + id) return Response.json(state);
    if (path === "imports/" + id + "/confirm") {
      writes.push(await req.json());
      return confirm();
    }
    if (path === "imports/" + id + "/result")
      return Response.json({
        total_rows: 1,
        rows: [
          {
            external_id: "p",
            created_account: true,
            credential_issuance_required: true,
            class_enrollment_id: "enrolled",
          },
        ],
      });
    return new Response(null, { status: 404 });
  });
  const close = vi.fn();
  let year = "now";
  const { result, rerender } = renderHook(() => useStudentImport(close, registry), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <RecordScopeProvider value={{ defaults: { school_year_id: year }, interval }}>
            <BrowserRouter>
              <ConfirmProvider>{children}</ConfirmProvider>
            </BrowserRouter>
          </RecordScopeProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.availableClasses).toHaveLength(1));
  const submit = () =>
    act(() => {
      result.current.submit();
      result.current.submit();
    });
  async function review(content = csv) {
    act(() => {
      result.current.setText(content);
      result.current.setClassId(classId);
    });
    expect(result.current.previewBlocked).toBe(false);
    submit();
    await waitFor(() => expect(result.current.state.isSuccess).toBe(true));
    act(() => result.current.setAcknowledged(true));
  }
  return {
    result,
    state,
    previews,
    writes,
    confirm,
    close,
    submit,
    review,
    changeYear() {
      year = "past";
      rerender();
    },
  };
}

it("reuses the command after a lost response and displays the actual enrollment result", async () => {
  const env = await school();
  await env.review();
  expect(env.previews).toEqual([
    expect.objectContaining({
      content: csv,
      defaults: { class_id: classId, valid_from: interval.start, valid_to: interval.end },
    }),
  ]);
  env.confirm.mockReturnValueOnce(new Response(null, { status: 503 }));
  env.submit();
  await waitFor(() => expect(env.result.current.execute.isError).toBe(true));
  act(() => env.result.current.edit());
  expect(env.result.current.plan?.id).toBe(id);
  env.submit();
  await waitFor(() =>
    expect(env.result.current.results.data?.entries).toEqual([
      { key: "p", reference: "p", created: true, credentials: true, enrollment: true },
    ]),
  );
  expect(env.writes).toEqual([
    {
      command_id: expect.any(String),
      expected_revision: "r1",
    },
    env.writes[0],
  ]);
  expect(env.result.current.dirty).toBe(false);
  act(() => env.result.current.close());
  expect(env.close).toHaveBeenCalledOnce();
});

it.each([
  { revision: "r2" },
  { can_confirm: false },
  { status: "revoked" },
  { expires_at: "invalid" },
  { expires_at: "2000-01-01" },
  { id: "another" },
])("rejects a changed final review %j before writing", async (change) => {
  const env = await school();
  await env.review();
  Object.assign(env.state, change);
  env.submit();
  await waitFor(() => expect(env.result.current.execute.isError).toBe(true));
  expect(env.writes).toEqual([]);
});

it("does not accept a receipt belonging to another plan", async () => {
  const env = await school();
  await env.review();
  env.confirm.mockReturnValueOnce(
    Response.json({ plan_id: "other", status: "completed", rows: [] }),
  );
  env.submit();
  await waitFor(() => expect(env.writes).toHaveLength(1));
  await waitFor(() => expect(env.result.current.execute.isError).toBe(true));
  expect(env.result.current.completed).toBe(false);
});

it("detects an already completed import without repeating confirmation", async () => {
  const env = await school();
  await env.review();
  env.state.status = "completed";
  env.submit();
  await waitFor(() => expect(env.result.current.completed).toBe(true));
  expect(env.writes).toEqual([]);
});

it("resolves class names in the active year and sends only selected registry columns", async () => {
  const env = await school(true);
  await env.review("external_id;first_name;last_name;class_name;extra\np;Jan;Novák;1.A;private");
  expect(env.previews).toEqual([
    expect.objectContaining({
      mode: "records",
      records: [expect.objectContaining({ class_id: classId, role: "student" })],
    }),
  ]);
  expect(JSON.stringify(env.previews)).not.toContain("private");
  env.changeYear();
  expect(env.result.current.yearChanged).toBe(true);
  env.submit();
  await waitFor(() => expect(env.result.current.execute.isError).toBe(true));
  expect(env.writes).toEqual([]);
  act(() => env.result.current.edit());
  expect(env.result.current.plan).toBeNull();
  expect(env.result.current.acknowledged).toBe(false);
});

it("blocks an unavailable default class and invalidates the plan on session replacement", async () => {
  const env = await school();
  act(() => {
    env.result.current.setText(csv);
    env.result.current.setClassId("past");
  });
  expect(env.result.current.classUnavailable).toBe(true);
  env.submit();
  expect(env.previews).toEqual([]);
  await env.review();
  act(() => useAuthStore.getState().setSessionUser(null));
  env.submit();
  await waitFor(() => expect(env.result.current.execute.isError).toBe(true));
  expect(env.writes).toEqual([]);
});

it("pages student and parent identity changes without confirming the plan", async () => {
  const { state, writes, previews } = await school();
  state.changes = { added: 0, changed: importPageSize + 1, skipped: 0, unresolved: 0 };
  state.identity_updates = Array.from({ length: importPageSize + 1 }, (_, index) => ({
    row: index % importPageSize,
    section: index === importPageSize ? "parents" : "students",
    user_id: crypto.randomUUID(),
    before_first_name: null,
    before_last_name: null,
    after_first_name: "Osoba",
    after_last_name: String(index),
  }));
  mountWorkspace(<ImportChanges plan={state} />);
  expect(screen.getByText("Dopad na matriku")).toBeVisible();
  expect(screen.getByText("Žáci · 1")).toBeVisible();
  expect(screen.queryByText("Rodiče · 1")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Načíst další" }));
  expect(screen.getByText("Rodiče · 1")).toBeVisible();
  expect(screen.getByText("Osoba " + importPageSize)).toBeVisible();
  expect(screen.getAllByText("Neuvedeno")).toHaveLength(importPageSize + 1);
  expect([...previews, ...writes]).toEqual([]);
});

it("shows only changed grant fields, the previous values and the reason", async () => {
  const { state, writes } = await school();
  state.grant_replacements = [
    {
      row: 3,
      grant_id: id,
      parent_id: crypto.randomUUID(),
      student_id: crypto.randomUUID(),
      before: { relationship: "parent", can_read: true, source: null, can_request_excuse: true },
      after: {
        relationship: "authorized_contact",
        can_read: false,
        source: "Pověření",
        can_request_excuse: true,
      },
      reason: "Změna rozsahu souhlasu",
    },
  ];
  mountWorkspace(<ImportChanges plan={state} />);
  const table = within(screen.getByRole("table"));
  expect(table.queryByText("Podávání omluvenek")).toBeNull();
  for (const [label, before, after] of [
    ["Vztah k žákovi", "Rodič", "Pověřená osoba"],
    ["Čtení záznamů", "Ano", "Ne"],
    ["Podklad oprávnění", "Neuvedeno", "Pověření"],
    ["Důvod nahrazení", "Neuvedeno", "Změna rozsahu souhlasu"],
  ] as const) {
    const row = mustExist(table.getByText(label).closest("tr"));
    expect(row.cells).toHaveLength(4);
    ["4", label, before, after].forEach((value, index) => {
      expect(within(mustExist(row.cells[index])).getByText(value)).toBeVisible();
    });
  }
  expect(writes).toEqual([]);
});

it("maps pasted columns and opens a previous import without replacing the draft", async () => {
  const state = {
    id,
    status: "completed",
    total_rows: 5,
    issues: [],
    created_at: "2026-09-11T12:00:00Z",
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/classes"))
      return Response.json([{ id: classId, school_year_id: "now", name: "1.A" }]);
    if (path.endsWith("/imports")) return Response.json([state]);
    if (path.endsWith("/imports/" + id)) return Response.json(state);
    return new Response(null, { status: 404 });
  });
  mountWorkspace(
    <RecordScopeProvider value={{ defaults: { school_year_id: "now" }, interval }}>
      <StudentImportPage onClose={vi.fn()} registry={false} />
    </RecordScopeProvider>,
  );
  const input = screen.getByRole("textbox", { name: /Data včetně hlavičky/ });
  fireEvent.change(input, { target: { value: csv } });
  expect(screen.getByText("Přiřazení sloupců")).toBeVisible();
  fireEvent.change(screen.getByRole("textbox", { name: /Zdroj dat/ }), {
    target: { value: "Evidence" },
  });
  await waitFor(() =>
    expect(screen.getByRole("combobox", { name: /Zařadit všechny/ })).toBeEnabled(),
  );
  await chooseOption(screen.getByRole("combobox", { name: /Zařadit všechny/ }), "1.A");
  fireEvent.click(screen.getByText("Moje poslední importy"));
  fireEvent.click(await screen.findByText("Podrobnosti importu"));
  expect(await screen.findByText(/Řádků 5, nalezených problémů 0/)).toBeVisible();
  expect(input).toHaveValue(csv);
  fireEvent.click(screen.getByText("Moje poslední importy"));
  expect(screen.queryByText("Podrobnosti importu")).toBeNull();
});
