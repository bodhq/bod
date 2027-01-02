import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { RecordScopeProvider } from "@core/records/scope";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { AutomaticGroupBuilder } from "@modules/school/groups/components/AutomaticGroupBuilder";
import { useAutomaticGroupBuilder } from "@modules/school/groups/hooks/useAutomaticGroupBuilder";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const baseUrl = apiClient.getConfig().baseUrl;
const id = crypto.randomUUID();
const classId = crypto.randomUUID();
const year = crypto.randomUUID();
const source = crypto.randomUUID();
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

async function setup(existing = false, interrupt = false, fault = "") {
  const calls: string[] = [];
  const onCreated = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const targets = [crypto.randomUUID(), crypto.randomUUID()];
  const groups = targets.map((key, index) => ({
    id: key,
    name: "Skupina " + index,
    division_id: source,
    position: index + 1,
  }));
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = mustExist(new URL(request.url).pathname.split("/").pop());
    if (request.method === "GET")
      return Response.json(
        existing && path === "group-divisions"
          ? [
              {
                id: source,
                class_id: classId,
                name: "Dělení",
                method: "alphabetical",
                effective_from: interval.start,
              },
            ]
          : [],
      );
    const body = await request.json();
    calls.push(path);
    if (path === "group-divisions" && fault === "class")
      return Response.json({ ...body, id: source, class_id: id });
    if (path === "teaching-groups") {
      if (fault === "session") useAuthStore.getState().setSessionUser(null);
      if (fault === "year") return Response.json({ ...body, id, school_year_id: source });
      if (fault === "duplicate") return Response.json({ ...body, id });
    }
    if (path === "teaching-groups" && body.position === 2 && interrupt) {
      interrupt = false;
      return Response.json({ detail: "offline" }, { status: 503 });
    }
    return Response.json({
      ...body,
      id: path === "teaching-groups" ? targets[body.position - 1] : source,
    });
  });
  const { result } = renderHook(
    () =>
      useAutomaticGroupBuilder({
        open: true,
        initialClassId: classId,
        classes: [{ id: classId, name: "2.A" }],
        onCreated,
        context: {
          from: interval.start,
          to: interval.end,
          membershipAvailable: true,
          groups: existing ? groups : [],
          memberships: existing ? [{ group_id: targets[0], student_id: id }] : [],
          enrollments: [id, source, id].map((field, index) => ({
            student_id: String(index),
            class_id: classId,
            study_field_id: field,
            valid_from: interval.start,
            valid_to: interval.end,
          })),
        },
      }),
    {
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
    },
  );
  await waitFor(() => expect(result.current.queries.every((q) => q.isSuccess)).toBe(true));
  const run = () =>
    act(async () => {
      await result.current.generate.mutateAsync();
    });
  return { result, calls, onCreated, targets, run };
}

it.each([
  "class",
  "session",
  "year",
  "duplicate",
])("stops automatic division on a %s mismatch", async (fault) => {
  const { result, calls, onCreated } = await setup(false, false, fault);
  await act(async () => {
    await expect(result.current.generate.mutateAsync()).rejects.toBeDefined();
  });
  expect(calls).toEqual([
    "group-divisions",
    ...Array(fault === "class" ? 0 : fault === "duplicate" ? 2 : 1).fill("teaching-groups"),
  ]);
  expect(onCreated).not.toHaveBeenCalled();
});

it("resumes a failed group creation without duplicating the division or first group", async () => {
  const { result, calls, onCreated, targets, run } = await setup(false, true);
  expect(result.current.valid).toBe(true);
  await act(async () => {
    await expect(result.current.generate.mutateAsync()).rejects.toBeDefined();
  });
  expect(result.current.locked).toBe(true);
  expect(onCreated).not.toHaveBeenCalled();
  await run();
  expect(calls).toEqual([
    "group-divisions",
    "teaching-groups",
    "teaching-groups",
    "teaching-groups",
    "generate",
  ]);
  expect(onCreated).toHaveBeenCalledWith(targets[0]);
  expect(result.current.locked).toBe(false);
});

it("requires confirmation before replacing active memberships", async () => {
  const { result, calls, run } = await setup(true);
  act(() => result.current.setSource(source));
  expect(result.current.affected).toHaveLength(1);
  expect(result.current.valid).toBe(false);
  act(() => result.current.setConfirmRecompute(true));
  expect(result.current.valid).toBe(true);
  await run();
  expect(calls).toEqual(["generate"]);
});

it("writes one mapping per distinct field and excludes expired students", async () => {
  const { result, calls, run } = await setup();
  act(() => result.current.setMethod("study_field"));
  expect(result.current.counts).toEqual([2, 1]);
  act(() => result.current.setMapping({ [id]: 1, [source]: 0 }));
  expect(result.current.counts).toEqual([1, 2]);
  act(() => result.current.setDay(interval.end));
  expect(result.current.enrollments).toHaveLength(0);
  expect(result.current.valid).toBe(false);
  act(() => result.current.setDay(interval.start));
  await run();
  expect(calls.slice(-3)).toEqual([
    "group-study-field-rules",
    "group-study-field-rules",
    "generate",
  ]);
});

it("prevents uncovered assignments, duplicate names and more groups than students", async () => {
  const { result, calls } = await setup();
  act(() => result.current.setMethod("specialization"));
  expect(result.current.uncovered).toBe(true);
  expect(result.current.valid).toBe(false);
  act(() => {
    result.current.setMethod("alphabetical");
    result.current.setNames({ 0: " A ", 1: "A" });
  });
  expect(result.current.uniqueNames).toBe(false);
  expect(result.current.valid).toBe(false);
  act(() => {
    result.current.setNames({});
    result.current.setCount(4);
  });
  expect(result.current.valid).toBe(false);
  act(() => result.current.reset());
  expect(result.current.dirty).toBe(false);
  expect(result.current.valid).toBe(true);
  expect(calls).toEqual([]);
});

it("reviews distinct group names, returns to edit and saves only the final names", async () => {
  const writes: { name?: string }[] = [];
  const onCreated = vi.fn();
  vi.stubGlobal("fetch", async (request: Request) => {
    if (request.method === "GET") return Response.json([]);
    const body = await request.json();
    writes.push(body);
    return Response.json({ ...body, id: crypto.randomUUID() });
  });
  mountWorkspace(
    <RecordScopeProvider value={{ defaults: { school_year_id: year }, interval }}>
      <AutomaticGroupBuilder
        open
        initialClassId={classId}
        classes={[{ id: classId, name: "2.A" }]}
        specializations={[]}
        studyFields={[]}
        onClose={vi.fn()}
        onBack={vi.fn()}
        onCreated={onCreated}
        context={{
          from: interval.start,
          to: interval.end,
          membershipAvailable: true,
          groups: [],
          memberships: [],
          enrollments: [id, source].map((student_id) => ({
            student_id,
            class_id: classId,
            valid_from: interval.start,
            valid_to: interval.end,
          })),
        }}
      />
    </RecordScopeProvider>,
  );
  const field = (name: string) => screen.getByRole("textbox", { name });
  const button = (name: string) => screen.getByRole("button", { name });
  const review = "Zkontrolovat dělení";
  await screen.findByRole("button", { name: review });
  fireEvent.change(field("Název dělení"), { target: { value: "Semináře" } });
  for (const number of [1, 2])
    fireEvent.change(field("Skupina " + number), { target: { value: "Drama" } });
  expect(button(review)).toBeDisabled();
  fireEvent.change(field("Skupina 2"), { target: { value: "Sbor" } });
  fireEvent.click(button(review));
  expect(await screen.findByText("Sbor")).toBeVisible();
  fireEvent.click(button("Zpět k nastavení"));
  expect(await screen.findByDisplayValue("Drama")).toBeVisible();
  expect(writes).toEqual([]);
  fireEvent.change(field("Skupina 2"), { target: { value: "Tanec" } });
  fireEvent.click(button(review));
  fireEvent.click(await screen.findByRole("button", { name: "Vytvořit skupiny automaticky" }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
  expect(writes.map((row) => row.name)).toEqual(["Semináře", "Drama", "Tanec", undefined]);
});
