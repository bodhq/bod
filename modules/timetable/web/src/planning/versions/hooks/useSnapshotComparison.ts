import type { EntityDifference } from "@bod/api-client/types.gen";

import {
  zComparisonApiV1TimetableSnapshotComparisonGetQuery,
  zSnapshotsApiV1TimetableTimetableVersionsVersionIdSnapshotsGetQuery,
} from "@bod/api-client/zod.gen";
import {
  i18n,
  recordQueries,
  usePagedRows,
  usePageSeries,
  useRecordCatalog,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { versionApi } from "../api";
import { versionQueries } from "../queries";

const comparisonFields = zComparisonApiV1TimetableSnapshotComparisonGetQuery.shape;
const historyLimit =
  zSnapshotsApiV1TimetableTimetableVersionsVersionIdSnapshotsGetQuery.shape.limit;
// Krátký výběr historie, delší seznam změn. Obě části porovnání sdílejí posun.
const pageSize = historyLimit.safeParse(4).data ?? historyLimit.parse(undefined);
const comparisonSize = Math.min(
  20,
  comparisonFields.limit.unwrap().unwrap().maxValue ?? Infinity,
  comparisonFields.metric_limit.unwrap().unwrap().maxValue ?? Infinity,
);

// jedna stranka odpovida rozsahu serveru i exportu, soucty nesmi predstirat celou variantu
function groupDifferences(rows: EntityDifference[]) {
  const groups = new Map<string, { assignmentId?: string; changes: EntityDifference[] }>();
  for (const row of rows) {
    const id =
      row.entity_type === "teaching_assignments"
        ? (row.after_id ?? row.before_id)
        : (row.after?.teaching_assignment_id ?? row.before?.teaching_assignment_id);
    const assignmentId = typeof id === "string" ? id : undefined;
    const key = assignmentId ?? row.entity_type;
    const group = groups.get(key);
    if (group) group.changes.push(row);
    else groups.set(key, { assignmentId, changes: [row] });
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
}

export function useSnapshotComparison(versionId: string) {
  const client = useQueryClient();
  const { getResource } = useRecordCatalog(),
    command = usePlanningCommand();
  const versions = useQuery(recordQueries.all(getResource("timetable_versions")));
  const [target, setTarget] = useState(""),
    [beforeId, setBefore] = useState(""),
    [afterId, setAfter] = useState("");
  const selected = target || versionId;
  const page = (id: string, start: number) => ({
    queryKey: [...workspaceKey, "snapshots", id, start, pageSize],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const rows = await versionApi.snapshots({
        path: { version_id: id },
        query: { offset: start, limit: pageSize },
        signal,
      });
      if (rows.some((row) => row.timetable_version_id !== id))
        throw new Error(i18n.t("timetable:commands.changed"));
      return rows;
    },
  });
  const a = usePagedRows((start) => page(versionId, start), pageSize);
  const alternative = usePagedRows(
    (start) => ({ ...page(selected, start), enabled: selected !== versionId }),
    pageSize,
  );
  // v jedne variante porovname posledni dva snimky, u ruznych vzdy nejnovejsi
  const samePage = selected === versionId;
  const b = samePage ? a : alternative;
  const base = a.data?.find((row) => row.id === beforeId);
  const next = b.data?.find((row) => row.id === afterId);
  const before =
    base?.id ??
    (samePage && !next ? a.data?.[1]?.id : undefined) ??
    a.data?.find((row) => row.id !== next?.id)?.id ??
    "";
  const after = next?.id ?? b.data?.find((row) => row.id !== before)?.id ?? "";
  const aOverview = useQuery(versionQueries.overview(versionId)),
    bOverview = useQuery(versionQueries.overview(selected));
  const currentBefore = a.data?.some((row) => row.revision === aOverview.data?.revision);
  const currentAfter = b.data?.some((row) => row.revision === bOverview.data?.revision);
  const first = a.data?.find((row) => row.id === before);
  const second = b.data?.find((row) => row.id === after);
  const reversed =
    !!first && !!second && Date.parse(first.created_at) > Date.parse(second.created_at);
  const capture = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string; side: "before" | "after" }) =>
      command(`snapshot:${id}`, revision, {}, (body) =>
        versionApi.snapshot({ path: { version_id: id }, body }),
      ),
    onSuccess: async (row, variables) => {
      if (variables.side === "before") {
        setBefore(row.id);
        setAfter(after);
      } else {
        setAfter(row.id);
        setBefore(before);
      }
      await client.invalidateQueries({ queryKey: [...workspaceKey, "snapshots", variables.id] });
    },
  });
  const comparison = usePageSeries(
    (offset) => ({
      queryKey: [
        ...workspaceKey,
        "snapshot-comparison",
        before,
        first?.revision,
        after,
        second?.revision,
        offset,
        comparisonSize,
      ],
      queryFn: async ({ signal }) => {
        const result = await versionApi.compare({
          query: {
            before_snapshot_id: before,
            after_snapshot_id: after,
            offset,
            limit: comparisonSize,
            metric_offset: offset,
            metric_limit: comparisonSize,
          },
          signal,
        });
        if (
          result.before_snapshot_id !== before ||
          result.after_snapshot_id !== after ||
          result.before_revision !== first?.revision ||
          result.after_revision !== second?.revision ||
          result.offset !== offset ||
          result.metric_offset !== offset ||
          result.limit !== comparisonSize ||
          result.metric_limit !== comparisonSize
        )
          throw new Error(i18n.t("timetable:commands.changed"));
        return result;
      },
      enabled: !!first && !!second && before !== after,
    }),
    {
      size: comparisonSize,
      count: (p) => Math.max(p.differences.length, p.metric_differences.length),
      total: (p) => Math.max(p.total, p.total_metric_differences),
      merge: (pages) => ({
        ...pages[0],
        differences: pages.flatMap((p) => p.differences),
        metric_differences: pages.flatMap((p) => p.metric_differences),
      }),
    },
  );

  return {
    versions,
    currentBefore,
    currentAfter,
    reversed,
    groups: groupDifferences(comparison.data?.differences ?? []),
    pageSize,
    selected,
    setTarget: (value: string) => {
      setTarget(value);
      setAfter("");
    },
    a,
    b,
    aOverview,
    bOverview,
    before,
    after,
    setBefore: (value: string) => {
      setBefore(value);
      setAfter(value === after ? before : after);
    },
    setAfter: (value: string) => {
      setAfter(value);
      setBefore(value === before ? after : before);
    },
    capture,
    comparison,
  };
}
