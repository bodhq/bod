import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import "@modules/timetable/i18n";
import { VersionComparison } from "@modules/timetable/planning/versions/components/VersionComparison";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { planningResult } from "../../fixtures/planning";
import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { draft, placement } from "./version-fixture";

const baseUrl = apiClient.getConfig().baseUrl;
const old = {
  timetable_version_id: "v",
  id: "older",
  revision: "r1",
  created_at: "2026-10-12T08:00:00Z",
};
const recent = {
  timetable_version_id: "v",
  id: "newer",
  revision: draft().revision,
  created_at: "2026-10-15T08:00:00Z",
};
const entry = placement("entry");
const changes = [
  {
    entity_type: "timetable_entries",
    kind: "changed",
    fields: ["day_of_week", "time_slot_id", "cycle_week_id", "is_locked"],
    before: entry,
    after: {
      ...entry,
      day_of_week: 1,
      time_slot_id: "second",
      cycle_week_id: "week-b",
      is_locked: true,
    },
  },
  {
    entity_type: "timetable_preferences",
    kind: "added",
    fields: [],
    before: null,
    after: { code: "minimize_gaps", weight: 5, parameters: { scope: "both", max_gaps: 2 } },
  },
  {
    entity_type: "teaching_assignments",
    kind: "removed",
    fields: ["teacher_id"],
    before_id: "czech",
    before: { teacher_id: "t" },
    after: null,
  },
];

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

function open(snapshots = [recent, old], editable = true, differences = changes) {
  const reads: URL[] = [];
  const writes: Request[] = [];
  const history = [...snapshots];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "tester", permissions: editable ? ["timetable.edit"] : ["timetable.read"] } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/snapshots")) {
      if (req.method === "POST") {
        writes.push(req.clone());
        history.unshift(recent);
        return Response.json(recent);
      }
      return Response.json(
        url.pathname.includes("/copy/")
          ? [{ ...recent, id: "backup", timetable_version_id: "copy" }]
          : history,
      );
    }
    if (url.searchParams.has("before_snapshot_id")) {
      reads.push(url);
      return Response.json({
        before_snapshot_id: url.searchParams.get("before_snapshot_id"),
        after_snapshot_id: url.searchParams.get("after_snapshot_id"),
        before_revision:
          url.searchParams.get("before_snapshot_id") === old.id ? old.revision : recent.revision,
        after_revision:
          url.searchParams.get("after_snapshot_id") === old.id ? old.revision : recent.revision,
        offset: Number(url.searchParams.get("offset")),
        metric_offset: Number(url.searchParams.get("metric_offset")),
        limit: Number(url.searchParams.get("limit")),
        metric_limit: Number(url.searchParams.get("metric_limit")),
        scoring_comparable: false,
        lineage_complete: false,
        comparability_reasons:
          url.searchParams.get("after_snapshot_id") === "backup"
            ? ["lineage_unavailable"]
            : ["different", "unknown"],
        total: differences.length,
        differences,
        affected_teacher_count: 7,
        affected_student_count: 28,
        total_metric_differences: 1,
        metric_differences: [{ code: "other", before_value: 2.5, after_value: 1 }],
      });
    }
    if (url.pathname.endsWith("/timetable-versions")) {
      const current = draft().version;
      return Response.json([
        { ...current, id: "v" },
        { ...current, id: "copy", name: "Záloha", teaching_plan_id: "independent" },
      ]);
    }
    if (url.pathname.endsWith("/copy/overview")) {
      const other = draft();
      other.plan.id = "independent";
      other.version = {
        ...other.version,
        id: "copy",
        name: "Záloha",
        teaching_plan_id: other.plan.id,
      };
      return Response.json(other);
    }
    return Response.json(planningResult(url) ?? []);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <VersionComparison versionId="v" onClose={vi.fn()} />
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  return { reads, writes };
}

it("compares the two latest snapshots chronologically and separates placements from preferences", async () => {
  const { reads } = open();
  expect(await screen.findByText(/Snímky nemají úplné vazby/)).toBeVisible();
  expect(reads).toHaveLength(1);
  expect(Object.fromEntries(mustExist(reads[0]).searchParams)).toMatchObject({
    before_snapshot_id: "older",
    after_snapshot_id: "newer",
    offset: "0",
    metric_offset: "0",
  });
  const group = await screen.findByText(/Český jazyk, 2.A, Jana Nová \(2\)/);
  fireEvent.click(group);
  expect(screen.getByText("Ne → Ano")).toBeInTheDocument();
  expect(screen.getByText("A → B")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Rozdíly ukazatelů"));
  expect(screen.getByText("2,5 → 1")).toBeInTheDocument();
});

it("captures a second revision and compares it with the original after refresh", async () => {
  const { reads, writes } = open([old], true, []);
  const capture = await screen.findByRole("button", { name: "Uložit aktuální snímek" });
  await waitFor(() => expect(capture).toBeEnabled());
  expect(reads).toHaveLength(0);
  fireEvent.click(capture);
  await screen.findByText(/V tomto výběru nejsou změny/);
  expect(writes).toHaveLength(1);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    command_id: expect.any(String),
    expected_revision: recent.revision,
  });
  expect(mustExist(reads[0]).searchParams.get("after_snapshot_id")).toBe("newer");
});

it.each([
  true,
  false,
])("does not capture an identical revision or compare a snapshot to itself (editor %s)", async (editable) => {
  const { reads, writes } = open([editable ? recent : old], editable);
  await screen.findByText("Podzimní varianta");
  expect(screen.queryByText("Uložit aktuální snímek")).toBeNull();
  expect(reads).toEqual([]);
  expect(writes).toEqual([]);
});

it("shows the server lineage warning only while the unrelated plan is selected", async () => {
  const { reads } = open();
  await screen.findByText(/Snímky nemají úplné vazby/);
  fireEvent.click(screen.getByRole("radio", { name: /Záloha/ }));
  await waitFor(() => expect(reads.at(-1)?.searchParams.get("after_snapshot_id")).toBe("backup"));
  expect(reads.at(-1)?.searchParams.get("before_snapshot_id")).toBe("newer");
  const warning = /Nelze spolehlivě přiřadit všechny záznamy/;
  expect(await screen.findByText(warning)).toBeVisible();
  expect(screen.queryByText(/Snímky nemají úplné vazby/)).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Historie této varianty" }));
  expect(await screen.findByText(/Snímky nemají úplné vazby/)).toBeVisible();
  expect(screen.queryByText(warning)).toBeNull();
});
