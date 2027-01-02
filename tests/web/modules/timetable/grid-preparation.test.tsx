import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { useBellSchedule } from "@modules/timetable/preparation/bells/hooks/useBellSchedule";
import { BellSchedule } from "@modules/timetable/preparation/bells/views/BellSchedule";
import { useCycleSequence } from "@modules/timetable/preparation/cycles/hooks/useCycleSequence";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";

const baseUrl = apiClient.getConfig().baseUrl;
const grid = { id: "00000000-0000-4000-8000-000000000001" };
const monday = "2026-10-12";
const weeks = ["A", "B"].map((code, index) => ({
  id: code,
  code,
  name: null,
  position: index + 1,
}));
const steps = weeks.map(({ id, position }) => ({
  id,
  cycle_week_id: id,
  position,
  duration_weeks: 1,
}));
const cycle = { revision: "v1", cycle_anchor_monday: monday, weeks, steps };
const slot = {
  id: "first",
  time_grid_id: grid.id,
  position: 1,
  start_time: "08:00",
  end_time: "08:45",
};

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

function server(data: unknown, failAt = 0) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (input: Request | string, init?: RequestInit) => {
    const req = new Request(input, init);
    const path = new URL(req.url).pathname;
    if (!path.endsWith("/cycle") && !path.endsWith("/time-slots"))
      return new Response(null, { status: 404 });
    if (req.method === "GET") return Response.json(data);
    const body = await req.json();
    writes.push(body);
    if (writes.length === failAt) return Response.json({ detail: "retry" }, { status: 503 });
    if (req.method === "PUT") return Response.json({ ...cycle, revision: "v2" });
    const saved = { ...body, id: "saved-" + body.position };
    if (Array.isArray(data)) data.push(saved);
    return Response.json(saved);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <BrowserRouter>
        <QueryClientProvider client={client}>
          <RecordCatalogProvider catalog={{ resources, workflows }}>
            <ConfirmProvider>{children}</ConfirmProvider>
          </RecordCatalogProvider>
        </QueryClientProvider>
      </BrowserRouter>
    );
  }
  return { wrapper, writes };
}

async function bells(data: (typeof slot)[] = [], readOnly = false, failAt = 0) {
  const { wrapper, writes } = server(data, failAt);
  const { result } = renderHook(() => useBellSchedule({ grid, readOnly }), { wrapper });
  await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
  return { result, writes };
}

it("restores a long break after temporarily shortening the day and blocks midnight overflow", async () => {
  const { result, writes } = await bells();
  act(() => {
    result.current.setBuilding(true);
    result.current.setCount(1);
  });
  expect(result.current.longAfter).toBe(0);
  expect(result.current.preview).toHaveLength(1);
  act(() => result.current.setCount(3));
  expect(result.current.preview[2]?.start_time).toBe("10:00:00");
  act(() => result.current.setStart("23:30"));
  expect(result.current.previewError).toBeTruthy();
  expect(result.current.preview).toEqual([]);
  expect(writes).toEqual([]);
});

it("resumes a partial day without duplicating a period or borrowing a slot from another grid", async () => {
  const { result, writes } = await bells([{ ...slot, time_grid_id: "other" }], false, 2);
  act(() => {
    result.current.setBuilding(true);
    result.current.setCount(3);
  });
  act(() => result.current.create.mutate());
  await waitFor(() => expect(result.current.create.isError).toBe(true));
  expect(result.current.slots).toHaveLength(1);
  expect(result.current.started).toBe(true);
  act(() => result.current.create.mutate());
  await waitFor(() => expect(result.current.create.isSuccess).toBe(true));
  expect(writes.map((row) => row.position)).toEqual([1, 2, 2, 3]);
  expect(writes.every((row) => row.time_grid_id === grid.id)).toBe(true);
  expect(result.current.building).toBe(false);
  act(() => result.current.add());
  expect(result.current.editor?.initial).toMatchObject({ position: 4, start_time: "10:55:00" });
});

it.each([
  true,
  false,
])("preserves existing bells when frozen or conflicting (locked %s)", async (locked) => {
  const { result, writes } = await bells([{ ...slot, end_time: "08:40" }], locked);
  act(() => result.current.create.mutate());
  await waitFor(() => expect(result.current.create.isError).toBe(true));
  expect(writes).toEqual([]);
});

async function sequence(frozen = false, failAt = 0, initial = cycle) {
  const { wrapper, writes } = server(initial, failAt);
  const onSaved = vi.fn();
  const onDirtyChange = vi.fn();
  const plan = { id: "plan", frozen_at: frozen ? monday : null };
  const { result } = renderHook(
    () =>
      useCycleSequence({
        plan,
        weeks: initial.weeks,
        steps: initial.steps,
        onSaved,
        onDirtyChange,
      }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.anchor).toBe(monday));
  return { result, writes, onSaved, onDirtyChange };
}

it("restores custom phases across presets and resets all unsaved changes", async () => {
  const { result, onDirtyChange } = await sequence();
  expect(result.current.preset).toBe("alternating");
  const phases = [{ key: "p", weekId: "B", duration: 3 }];
  act(() => result.current.change(phases));
  act(() => result.current.choosePreset("weekly"));
  expect(result.current.phases).toHaveLength(1);
  expect(result.current.phases[0]?.weekId).toBe("A");
  act(() => result.current.choosePreset("custom"));
  expect(result.current.phases).toEqual(phases);
  act(() => result.current.setAnchor("2026-10-13"));
  expect(result.current.valid).toBe(false);
  act(() => result.current.resetSequence());
  expect(result.current.preset).toBe("alternating");
  expect(result.current.anchor).toBe(monday);
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
});

it.each([0, 1.5, 53])("rejects a phase of %s weeks before writing", async (duration) => {
  const { result, writes } = await sequence();
  act(() => result.current.change([{ key: "p", weekId: "B", duration }]));
  act(() => result.current.save.mutate());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  expect(writes).toEqual([]);
});

it("reuses the command after a failed save and uses the returned revision on the next change", async () => {
  const { result, writes, onSaved } = await sequence(false, 1);
  act(() => result.current.choosePreset("weekly"));
  act(() => result.current.save.mutate());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  act(() => result.current.save.mutate());
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[0]).toMatchObject({
    expected_revision: "v1",
    steps: [{ week_code: "A", duration_weeks: 1 }],
  });
  act(() => result.current.weekSave.mutate({ row: weeks[0], body: { code: "X" } }));
  await waitFor(() => expect(result.current.weekSave.isSuccess).toBe(true));
  expect(writes[2]).toMatchObject({
    expected_revision: "v2",
    steps: [{ week_code: "X" }, { week_code: "B" }],
  });
});

it.each([
  true,
  false,
])("initializes alternating weeks only on editable plans (locked %s)", async (frozen) => {
  const { result, writes } = await sequence(frozen, 0, { ...cycle, weeks: [], steps: [] });
  act(() => result.current.setPattern("alternating"));
  act(() => result.current.prepare.mutate());
  await waitFor(() => expect(result.current.prepare.status).toBe(frozen ? "error" : "success"));
  expect(result.current.quickStart).toBe(frozen);
  if (frozen) expect(writes).toEqual([]);
  else expect(writes).toMatchObject([{ weeks: [{ code: "A" }, { code: "B" }] }]);
});

async function day(failAt = 0) {
  const { wrapper, writes } = server([], failAt);
  render(<BellSchedule grid={grid} />, { wrapper });
  fireEvent.click(await screen.findByText("Připravit celý den"));
  const count = await screen.findByRole("spinbutton", { name: /Počet hodin/ });
  const review = () =>
    fireEvent.click(screen.getByRole("button", { name: "Zkontrolovat zvonění" }));
  return { writes, count, review };
}

it("previews the complete day including breaks and preserves settings on back", async () => {
  const { review, count, writes } = await day();
  const field = (name: RegExp) => screen.getByRole("spinbutton", { name });
  fireEvent.change(count, { target: { value: "1" } });
  expect(field(/Běžná přestávka/)).toBeDisabled();
  fireEvent.change(count, { target: { value: "3" } });
  fireEvent.change(field(/Délka hodiny/), { target: { value: "40" } });
  fireEvent.change(field(/Běžná přestávka/), { target: { value: "5" } });
  fireEvent.change(field(/Velká přestávka/), { target: { value: "15" } });
  review();
  expect(await screen.findByText("Poté přestávka 15 min")).toBeVisible();
  expect(screen.getAllByText("40 min výuky")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Zpět k nastavení" }));
  expect(field(/Počet hodin/)).toHaveValue(3);
  expect(writes).toEqual([]);
  review();
  fireEvent.click(screen.getByRole("button", { name: "Použít toto zvonění" }));
  await screen.findByText("Přidat jednu hodinu");
  expect(writes).toMatchObject([
    { position: 1, start_time: "08:00:00", end_time: "08:40:00" },
    { position: 2, start_time: "08:45:00", end_time: "09:25:00" },
    { position: 3, start_time: "09:40:00", end_time: "10:20:00" },
  ]);
});

it("resumes a failed save from the review without adding duplicate lessons", async () => {
  const { review, count, writes } = await day(2);
  fireEvent.change(count, { target: { value: "2" } });
  review();
  fireEvent.click(screen.getByRole("button", { name: "Použít toto zvonění" }));
  const retry = await screen.findByRole("button", { name: "Dokončit uložení" });
  await waitFor(() => expect(retry).toBeEnabled());
  expect(screen.queryByText("Zpět k nastavení")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("Přidat jednu hodinu");
  expect(writes.map((item) => item.position)).toEqual([1, 2, 2]);
});

it("prevents a thirteenth lesson before entering review", async () => {
  const { count, writes } = await day();
  fireEvent.change(count, { target: { value: "13" } });
  expect(screen.getByRole("button", { name: "Zkontrolovat zvonění" })).toBeDisabled();
  expect(writes).toEqual([]);
});

it("does not offer creation for a read-only empty grid", async () => {
  const { wrapper } = server([]);
  render(<BellSchedule grid={grid} readOnly />, { wrapper });
  expect(await screen.findByText("Zvonění zatím není nastavené")).toBeVisible();
  expect(screen.queryByText("Připravit celý den")).toBeNull();
});
