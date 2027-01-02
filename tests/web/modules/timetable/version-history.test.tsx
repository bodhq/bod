import type {
  BodTimetableComparisonSnapshotRead,
  VersionOverview,
} from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import "@modules/timetable/i18n";
import { versionApi } from "@modules/timetable/planning/versions/api";
import { useSnapshotComparison } from "@modules/timetable/planning/versions/hooks/useSnapshotComparison";
import { useVersionComparison } from "@modules/timetable/planning/versions/hooks/useVersionComparison";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { getResource, resources, workflows } from "../../fixtures/catalog";
import { draft, placement } from "./version-fixture";

const originalBase = apiClient.getConfig().baseUrl;
const current = draft();
const currentId = current.version.id;
const versions = "/api/v1/timetable/timetable-versions";
const comparison = "/api/v1/timetable/snapshot-comparison";

function snapshot(
  id: string,
  day: number,
  version = currentId,
): BodTimetableComparisonSnapshotRead {
  return {
    id,
    created_by: "scheduler",
    created_at: `2026-08-${day}T08:00:00Z`,
    timetable_version_id: version,
    revision: id,
  };
}

function historyApi(
  snapshots: BodTimetableComparisonSnapshotRead[] = [],
  alternatives: VersionOverview[] = [],
  override: Record<string, unknown> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const calls: URL[] = [];
  const commands: unknown[] = [];
  const rows = [current, ...alternatives];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    calls.push(url);
    const { pathname, searchParams } = url;
    if (pathname === getResource("timetable_versions").path) {
      return Response.json(rows.map((row) => row.version));
    }
    if (pathname === comparison) {
      return Response.json({
        before_snapshot_id: searchParams.get("before_snapshot_id"),
        after_snapshot_id: searchParams.get("after_snapshot_id"),
        before_revision: searchParams.get("before_snapshot_id"),
        after_revision: searchParams.get("after_snapshot_id"),
        offset: Number(searchParams.get("offset")),
        metric_offset: Number(searchParams.get("metric_offset")),
        limit: Number(searchParams.get("limit")),
        metric_limit: Number(searchParams.get("metric_limit")),
        ...override,
        differences: [
          { entity_type: "teaching_assignments", after_id: "czech" },
          { entity_type: "timetable_entries", before: { teaching_assignment_id: "czech" } },
          { entity_type: "time_slots" },
        ],
        metric_differences: [],
        total: 3,
        total_metric_differences: 0,
      });
    }
    for (const row of rows) {
      const base = `${versions}/${row.version.id}`;
      if (pathname === `${base}/overview`) return Response.json(row);
      if (pathname !== `${base}/snapshots`) continue;
      if (request.method === "POST") {
        commands.push(await request.json());
        const created = snapshot(row.revision, 31, row.version.id);
        snapshots.unshift(created);
        return Response.json(created);
      }
      const offset = Number(searchParams.get("offset"));
      const limit = Number(searchParams.get("limit"));
      return Response.json(
        snapshots
          .filter((item) => item.timetable_version_id === row.version.id)
          .slice(offset, offset + limit),
      );
    }
    return new Response(null, { status: 404 });
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>{children}</RecordCatalogProvider>
      </QueryClientProvider>
    );
  }
  return { wrapper, calls, commands };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: originalBase });
});

it("never compares a lone snapshot to itself and refreshes the list after capture", async () => {
  const { wrapper, calls, commands } = historyApi([snapshot("previous", 21)]);
  const { result } = renderHook(() => useSnapshotComparison(currentId), { wrapper });
  await waitFor(() => expect(result.current.a.data).toHaveLength(1));
  expect(calls.some((url) => url.pathname === comparison)).toBe(false);
  expect(result.current.currentAfter).toBe(false);
  await act(async () => {
    await result.current.capture.mutateAsync({
      id: currentId,
      revision: current.revision,
      side: "after",
    });
  });
  await waitFor(() => expect(result.current.comparison.isSuccess).toBe(true));
  expect(commands).toEqual([
    { command_id: expect.any(String), expected_revision: current.revision },
  ]);
  expect(result.current.before).toBe("previous");
  expect(result.current.after).toBe(current.revision);
  expect(result.current.currentAfter).toBe(true);
});

it("swaps the selected snapshots and keeps assignment edits together with affected lessons", async () => {
  const { wrapper, calls } = historyApi([snapshot("latest", 23), snapshot("earlier", 22)]);
  const { result } = renderHook(() => useSnapshotComparison(currentId), { wrapper });
  await waitFor(() => expect(result.current.groups).toHaveLength(2));
  expect(result.current.groups.map((group) => [group.key, group.changes.length])).toEqual([
    ["czech", 2],
    ["time_slots", 1],
  ]);
  expect(result.current.reversed).toBe(false);
  act(() => result.current.setBefore("latest"));
  await waitFor(() => expect(result.current.comparison.isSuccess).toBe(true));
  expect(result.current.reversed).toBe(true);
  expect(result.current.after).toBe("earlier");
  const pairs = calls
    .filter((url) => url.pathname === comparison)
    .map(({ searchParams }) => [
      searchParams.get("before_snapshot_id"),
      searchParams.get("after_snapshot_id"),
    ]);
  expect(pairs).toEqual([
    ["earlier", "latest"],
    ["latest", "earlier"],
  ]);
  act(() => result.current.setAfter("latest"));
  expect(result.current.before).toBe("earlier");
  expect(result.current.reversed).toBe(false);
});

it("paginates the current history and compares the newest snapshots across variants", async () => {
  const other = draft();
  other.version.id = "copy";
  const rows = [25, 24, 23, 22, 21].map((day) => snapshot(String(day), day));
  const { wrapper } = historyApi([...rows, snapshot("copy-snapshot", 26, "copy")], [other]);
  const { result } = renderHook(() => useSnapshotComparison(currentId), { wrapper });
  await waitFor(() => expect(result.current.a.continuation.hasMore).toBe(true));
  act(() => result.current.a.continuation.onLoad());
  await waitFor(() => expect(result.current.a.data).toEqual(rows));
  expect(result.current.a.continuation.hasMore).toBe(false);
  act(() => result.current.setTarget("copy"));
  await waitFor(() => expect(result.current.after).toBe("copy-snapshot"));
  expect(result.current.before).toBe("25");
  expect(result.current.b.data).toHaveLength(1);
  expect(result.current.a.data).toEqual(rows);
});

it("restricts alternatives to the same plan and discards stale differences after switching", async () => {
  const foreign = draft();
  foreign.version = { ...foreign.version, id: "foreign", teaching_plan_id: "elsewhere" };
  foreign.plan.id = "elsewhere";
  const moved = draft([placement("moved", { day_of_week: 3 })]);
  moved.version.id = "moved";
  const copy = draft();
  copy.version.id = "copy";
  const { wrapper, calls } = historyApi([], [foreign, moved, copy]);
  const { result } = renderHook(() => useVersionComparison(currentId, current.plan.id), {
    wrapper,
  });
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.selected).toBe("moved");
  expect(result.current.differences).toMatchObject([{ kind: "changed" }]);
  act(() => result.current.setSelected("copy"));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.differences).toEqual([]);
  expect(calls.some((url) => url.pathname.includes("/foreign/"))).toBe(false);
});

it.each([
  { before_snapshot_id: "unrelated" },
  { after_snapshot_id: "unrelated" },
  { before_revision: "stale" },
  { after_revision: "stale" },
  { offset: 1 },
  { metric_offset: 1 },
  { limit: 1 },
  { metric_limit: 1 },
])("rejects a response outside the selected snapshots or page %j", async (override) => {
  const { wrapper } = historyApi([snapshot("latest", 23), snapshot("earlier", 22)], [], override);
  const { result } = renderHook(() => useSnapshotComparison(currentId), { wrapper });
  await waitFor(() => expect(result.current.comparison.isFetched).toBe(true));
  expect(result.current.comparison.isError).toBe(true);
  expect(result.current.groups).toEqual([]);
});

it("does not compare history rows from another version", async () => {
  const { wrapper, calls } = historyApi();
  vi.spyOn(versionApi, "snapshots").mockResolvedValue([
    snapshot("foreign", 23, "other"),
    snapshot("valid", 22),
  ]);
  const { result } = renderHook(() => useSnapshotComparison(currentId), { wrapper });
  await waitFor(() => expect(result.current.a.isError).toBe(true));
  expect(result.current.before).toBe("");
  expect(result.current.after).toBe("");
  expect(calls.some((url) => url.pathname === comparison)).toBe(false);
});
