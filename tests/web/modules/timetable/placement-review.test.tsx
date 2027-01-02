import type { ChangePreview } from "@bod/api-client/types.gen";
import type { ComponentProps } from "react";

import { apiClient } from "@core/api/client";
import "@modules/timetable/i18n";
import { PlacementReview } from "@modules/timetable/planning/editor/components/PlacementReview";
import { placementReplacements } from "@modules/timetable/planning/editor/placements";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";
import { second } from "./schedule-fixture";
import { draft, placement } from "./version-fixture";

const baseUrl = apiClient.getConfig().baseUrl;
const before = placement(crypto.randomUUID());
const after = { ...before, day_of_week: 2, time_slot_id: second.id };
const version = before.timetable_version_id;
const initial = {
  revision: draft().revision,
  replacements: placementReplacements([before], [after]),
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function review(overrides: Partial<ChangePreview> = {}, requested = initial) {
  const overview = draft([before]);
  const saved = vi.fn();
  const back = vi.fn();
  const closed = vi.fn();
  const setEditor = vi.fn();
  const preview: ChangePreview = {
    id: "proposal",
    timetable_version_id: version,
    revision: initial.revision,
    before: [before],
    after: [after],
    can_apply: true,
    issues: [],
    expires_at: new Date(Date.now() + 120000).toISOString(),
    affected_student_ids: ["p"],
    affected_teacher_ids: ["t"],
    unsupported_rules: [],
    metric_differences: null,
    soft_penalty_before: 0,
    soft_penalty_after: 2,
    ...overrides,
  };
  const previews: unknown[] = [];
  const writes: unknown[] = [];
  const confirm = vi.fn((command_id: string) =>
    Response.json({
      command_id,
      operation_id: preview.id,
      timetable_version_id: version,
      entries: [after],
      revision: "saved",
    }),
  );
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "POST") return new Response(null, { status: 404 });
    if (path === "/api/v1/timetable/timetable-versions/" + version + "/change-previews") {
      previews.push(await req.json());
      return Response.json(preview);
    }
    if (path === "/api/v1/timetable/change-previews/proposal/apply") {
      const body = await req.json();
      writes.push(body);
      return confirm(body.command_id);
    }
    return new Response(null, { status: 404 });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const model = {
    version: overview.version,
    writable: true,
    entries: [before],
    weeks: overview.cycle_weeks,
    slots: overview.time_slots,
    assignments: [{ ...overview.assignments[0], id: "czech" }],
    data: { overview, workloads: [] },
    label: () => "Český jazyk",
    name: (id: string) => (id === "r" ? "Knihovna" : "Jana Nová"),
    placementDraft: { ...initial, origin: { existing: before, initial: after } },
    planning: { errors: [], available: () => false },
    refresh: vi.fn(async () => {}),
    clearSelection: vi.fn(),
    setEditor,
  };
  const tree = () => (
    <QueryClientProvider client={client}>
      <PlacementReview
        model={model as unknown as ComponentProps<typeof PlacementReview>["model"]}
        initial={requested}
        onSaved={saved}
        onBack={back}
        onClose={closed}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(tree());
  return {
    previews,
    writes,
    confirm,
    saved,
    back,
    closed,
    preview,
    model,
    setEditor,
    update: () => rerender(tree()),
  };
}

async function applyButton() {
  return screen.findByRole("button", { name: "Potvrdit změnu" });
}

it("retries the reviewed change with the same command after losing the response", async () => {
  const state = review();
  state.confirm.mockReturnValueOnce(new Response(null, { status: 503 }));
  const apply = await applyButton();
  expect(state.previews).toEqual([
    {
      expected_revision: initial.revision,
      replacements: initial.replacements,
      include_metrics: false,
    },
  ]);
  expect(screen.getByText("Změnu lze uložit")).toBeVisible();
  fireEvent.click(apply);
  await screen.findByRole("alert");
  expect(state.saved).not.toHaveBeenCalled();
  fireEvent.click(await applyButton());
  await waitFor(() => expect(state.saved).toHaveBeenCalledOnce());
  expect(state.writes).toEqual([
    { command_id: expect.any(String), expected_revision: initial.revision },
    state.writes[0],
  ]);
});

it("requires a fresh preview after expiry", async () => {
  const state = review({ expires_at: "2020-01-01T10:00:00Z" });
  await screen.findByText(/Platnost náhledu vypršela/);
  state.preview.expires_at = new Date(Date.now() + 120000).toISOString();
  fireEvent.click(screen.getByRole("button", { name: "Zkontrolovat změnu" }));
  await applyButton();
  expect(state.previews).toHaveLength(2);
  expect(state.writes).toEqual([]);
});

it.each(["blocked", "unchanged"])("routes %s proposals back to editing", async (kind) => {
  const state =
    kind === "blocked"
      ? review({ can_apply: false })
      : review(
          { after: [before] },
          { ...initial, replacements: placementReplacements([before], [before]) },
        );
  await screen.findByText(/Změnu nelze uložit|Návrh neobsahuje žádnou změnu/);
  fireEvent.click(await screen.findByRole("button", { name: "Upravit umístění" }));
  expect(state.back).toHaveBeenCalledOnce();
  expect(state.writes).toEqual([]);
});

it.each([
  { revision: "other" },
  { timetable_version_id: "other" },
  { after: [{ ...after, room_id: "other" }] },
  { after: [{ ...after, id: "other" }] },
  { before: [] },
  { before: [before, before] },
  { after: [{ ...after, timetable_version_id: "other" }] },
])("rejects an unrelated preview %j", async (change) => {
  const state = review(change);
  await screen.findByText("Rozvrh se mezitím změnil");
  expect(screen.queryByRole("button", { name: "Potvrdit změnu" })).toBeNull();
  expect(state.writes).toEqual([]);
});

it("rebases only the selected time after a concurrent room change", async () => {
  const state = review();
  await applyButton();
  const current = { ...before, room_id: "changed" };
  state.model.entries = [current];
  state.model.data.overview.revision = "updated";
  state.update();
  fireEvent.click(await screen.findByRole("button", { name: "Obnovit podklady" }));
  fireEvent.click(await screen.findByRole("button", { name: "Upravit umístění" }));
  expect(state.setEditor).toHaveBeenCalledWith({
    existing: current,
    initial: { ...after, room_id: "changed" },
  });
  expect(state.writes).toEqual([]);
});

it("does not mark a different operation as saved", async () => {
  const state = review();
  state.confirm.mockImplementationOnce((command_id) =>
    Response.json({
      command_id,
      operation_id: "other",
      timetable_version_id: version,
      revision: "changed",
      entries: [],
    }),
  );
  fireEvent.click(await applyButton());
  await screen.findByRole("alert");
  expect(state.saved).not.toHaveBeenCalled();
});
