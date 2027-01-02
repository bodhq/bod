import type { WorkloadResult } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { WorkloadBatch } from "@modules/timetable/preparation/teaching-loads/components/WorkloadBatch";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const id = crypto.randomUUID();
const plan = crypto.randomUUID();
const week = crypto.randomUUID();
const assignment = {
  teaching_plan_id: plan,
  group_id: crypto.randomUUID(),
  teacher_id: crypto.randomUUID(),
  subject_id: crypto.randomUUID(),
  consecutive_periods: 1,
};
const revision = "a".repeat(64);
const result: WorkloadResult = {
  assignment_ids: [],
  blocked_row: null,
  reason: null,
  issues: [],
  preview_revision: revision,
  confirmation_available: true,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function batch(preview: Partial<WorkloadResult> = {}, value = "3", original = "2") {
  const close = vi.fn();
  const clear = vi.fn();
  const submit = vi.fn(async () => Response.json({ ...result, assignment_ids: [id] }));
  const requests: unknown[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === "/api/v1/timetable/teaching-assignments")
      return Response.json([{ ...assignment, id }]);
    if (path === "/api/v1/timetable/teaching-assignment-weeks") return Response.json([]);
    const prefix = "/api/v1/timetable/teaching-plans/" + plan + "/workloads/";
    if (!path.startsWith(prefix) || req.method !== "POST")
      return new Response(null, { status: 404 });
    requests.push(await req.json());
    if (path === prefix + "preview") return Response.json({ ...result, ...preview });
    if (path === prefix + "confirm") return submit();
    return new Response(null, { status: 404 });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (next: string) => (
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <WorkloadBatch
            plan={plan}
            assignments={[{ ...assignment, id }]}
            weeks={[{ id: week, code: "A" }]}
            title={() => "Matematika"}
            loads={[{ teaching_assignment_id: id, cycle_week_id: week, periods: 2 }]}
            drafts={{
              drafts: { [id + ":" + week]: { assignment: id, week, value: next, original } },
              count: 1,
              edit: vi.fn(),
              clear,
              discard: vi.fn(),
            }}
            close={close}
          />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(value));
  return { close, clear, submit, requests, change: (next: string) => rerender(tree(next)) };
}

const save = () => screen.getByRole("button", { name: /Uložit dotace/ });
const delta = "Týden A, původně 2, nově 3";

it.each([
  "",
  "-1",
  "3.5",
  "2",
])("does not submit invalid or unchanged periods %j", async (value) => {
  const state = batch({}, value);
  await screen.findByText(value === "2" ? /už mají tyto dotace/ : /Zkontrolujte rozepsané/);
  expect(save()).toBeDisabled();
  expect(state.requests).toEqual([]);
});

it("requires both acknowledgements and sends the reviewed revision with the exact delta", async () => {
  const state = batch(
    { issues: [{ code: "teacher_collision", severity: "error", message: "collision" }] },
    "3",
    "1",
  );
  await screen.findByText(delta);
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Chci přepsat/));
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Dopady jsem/));
  fireEvent.click(save());
  await waitFor(() => expect(state.close).toHaveBeenCalledOnce());
  const changes = [{ assignment, assignment_id: id, periods: { [week]: 3 } }];
  expect(state.requests).toEqual([
    { changes },
    { changes, expected_revision: revision, command_id: expect.any(String) },
  ]);
  expect(state.clear).toHaveBeenCalledOnce();
});

it("rechecks a changed draft before enabling confirmation", async () => {
  const state = batch();
  await screen.findByText(delta);
  state.change("4");
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Načíst nové porovnání" }));
  await screen.findByText(/původně 2, nově 4/);
  expect(save()).toBeEnabled();
  expect(state.requests).toHaveLength(2);
  expect(state.submit).not.toHaveBeenCalled();
});

it.each([
  { preview_revision: "" },
  { blocked_row: 1 },
  { assignment_ids: [id] },
])("rejects a malformed preview %j", async (preview) => {
  const state = batch(preview);
  await screen.findByRole("alert");
  expect(save()).toBeDisabled();
  expect(state.submit).not.toHaveBeenCalled();
});

it("identifies the blocked assignment", async () => {
  batch({ confirmation_available: false, blocked_row: 1, reason: "workload_invalid" });
  await screen.findByText(/Zkontrolujte úvazek Matematika/);
  expect(save()).toBeDisabled();
});

it.each([
  { assignment_ids: [] },
  { assignment_ids: [crypto.randomUUID()] },
  { preview_revision: "b".repeat(64) },
])("preserves drafts after a mismatched receipt %j", async (receipt) => {
  const state = batch();
  state.submit.mockResolvedValueOnce(
    Response.json({ ...result, assignment_ids: [id], ...receipt }),
  );
  await screen.findByText(delta);
  fireEvent.click(save());
  await waitFor(() => expect(state.submit).toHaveBeenCalledOnce());
  await screen.findByText(/Ověření zopakuje původní příkaz/);
  expect(state.clear).not.toHaveBeenCalled();
  expect(state.close).not.toHaveBeenCalled();
});
