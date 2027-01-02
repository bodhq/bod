import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import "@modules/timetable/i18n";
import { useTeachingBlocks } from "@modules/timetable/preparation/blocks/hooks/useTeachingBlocks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { planningResult } from "../../fixtures/planning";
import { mustExist } from "../../must-exist";

// Smaller limits than the deployed schema expose duplicated constants in the editor.
vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const api = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  const shape = api.zBlockWrite.shape;
  return {
    ...api,
    zBlockWrite: api.zBlockWrite.extend({
      name: shape.name.max(8),
      teaching_assignment_ids: shape.teaching_assignment_ids.max(3),
    }),
  };
});

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

async function start(stale = false) {
  const writes: Request[] = [];
  let reads = 0;
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "planner",
      active_role: "admin",
      permissions: [
        "school.manage",
        "rooms.manage",
        "timetable.edit",
        "timetable.read",
        "users.manage",
      ],
    } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (url.pathname.endsWith("/cycle"))
      return Response.json({
        ...Object(planningResult(url)),
        revision: stale && ++reads > 1 ? "new" : "base",
      });
    return Response.json(planningResult(url) ?? []);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useTeachingBlocks("plan"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>{children}</RecordCatalogProvider>
      </QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.open.mutate(undefined));
  await waitFor(() =>
    expect(result.current.open.isSuccess || result.current.open.isError).toBe(true),
  );
  return { result, writes };
}

it("refuses to open a draft across two cycle revisions", async () => {
  const { result, writes } = await start(true);
  expect(result.current.open.isError).toBe(true);
  expect(result.current.editor).toBeNull();
  expect(writes).toHaveLength(0);
});

it("validates the block before sending the selected week and cycle revision", async () => {
  const { result, writes } = await start();
  const draft = mustExist(result.current.editor);
  expect(result.current.memberLimit).toBe(3);
  expect(result.current.nameLimit).toBe(8);
  const members = ["czech", "math", "art"];
  act(() => result.current.setEditor({ ...draft, name: "12345678", members }));
  expect(result.current.valid).toBe(true);
  act(() => result.current.setEditor({ ...draft, name: "123456789", members }));
  expect(result.current.valid).toBe(false);
  act(() => result.current.setEditor({ ...draft, name: "Blok", members: [...members, "music"] }));
  expect(result.current.valid).toBe(false);
  act(() => result.current.setEditor(draft));
  expect(draft.weekId).toBe("week-a");
  expect(result.current.dirty).toBe(false);
  act(() => result.current.filterSearch("cesky"));
  expect(result.current.visibleAssignments.map((row) => row.id)).toEqual(["czech"]);
  act(() => result.current.filterSelection(true));
  expect(result.current.visibleAssignments).toEqual([]);
  act(() => result.current.setEditor({ ...draft, name: " Blok ", members: ["czech"] }));
  expect(result.current.valid).toBe(false);
  act(() => result.current.save.mutate());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  expect(writes).toHaveLength(0);
  act(() => result.current.setEditor({ ...draft, name: " Blok ", members: ["czech", "math"] }));
  expect(result.current.dirty).toBe(true);
  act(() => result.current.save.mutate());
  await waitFor(() => expect(result.current.editor).toBeNull());
  expect(writes).toHaveLength(1);
  expect(await writes[0]?.json()).toMatchObject({
    name: "Blok",
    cycle_week_id: "week-a",
    expected_revision: "base",
    teaching_assignment_ids: ["czech", "math"],
    command_id: expect.any(String),
  });
});
