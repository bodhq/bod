import type { EntityDifference } from "@bod/api-client/types.gen";

import { recordQueries, useRecordCatalog, workspaceKey } from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { versionApi } from "../api";
import { versionQueries } from "../queries";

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
  const pageSize = 4;
  const { getResource } = useRecordCatalog(),
    command = usePlanningCommand();
  const versions = useQuery(recordQueries.all(getResource("timetable_versions")));
  const [target, setTarget] = useState(""),
    [beforeId, setBefore] = useState(""),
    [afterId, setAfter] = useState(""),
    [offset, setOffset] = useState(0),
    [metricOffset, setMetricOffset] = useState(0),
    [beforeOffset, setBeforeOffset] = useState(0),
    [afterOffset, setAfterOffset] = useState(0);
  const selected = target || versionId;
  const page = (id: string, start: number) => ({
    queryKey: [...workspaceKey, "snapshots", id, start, pageSize],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      versionApi.snapshots({
        path: { version_id: id },
        query: { offset: start, limit: pageSize },
        signal,
      }),
  });
  const a = useQuery(page(versionId, beforeOffset));
  const b = useQuery(page(selected, afterOffset));
  // v jedne variante porovname posledni dva snimky, u ruznych vzdy nejnovejsi
  const samePage = selected === versionId && beforeOffset === afterOffset;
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
  const capture = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string; side: "before" | "after" }) =>
      command(`snapshot:${id}`, revision, {}, (body) =>
        versionApi.snapshot({ path: { version_id: id }, body }),
      ),
    onSuccess: async (row, variables) => {
      if (variables.side === "before") {
        setBeforeOffset(0);
        setBefore(row.id);
        setAfter(after);
      } else {
        setAfterOffset(0);
        setAfter(row.id);
        setBefore(before);
      }
      await client.invalidateQueries({ queryKey: [...workspaceKey, "snapshots", variables.id] });
      setOffset(0);
      setMetricOffset(0);
    },
  });
  const comparison = useQuery({
    queryKey: [...workspaceKey, "snapshot-comparison", before, after, offset, metricOffset],
    queryFn: ({ signal }) =>
      versionApi.compare({
        query: {
          before_snapshot_id: before,
          after_snapshot_id: after,
          offset,
          limit: 20,
          metric_offset: metricOffset,
          metric_limit: 20,
        },
        signal,
      }),
    enabled: !!before && !!after && before !== after,
  });
  const reset = () => {
    setOffset(0);
    setMetricOffset(0);
  };
  return {
    versions,
    groups: groupDifferences(comparison.data?.differences ?? []),
    pageSize,
    selected,
    setTarget: (value: string) => {
      setTarget(value);
      setAfter("");
      setAfterOffset(0);
      reset();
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
      reset();
    },
    setAfter: (value: string) => {
      setAfter(value);
      setBefore(value === before ? after : before);
      reset();
    },
    offset,
    setOffset,
    metricOffset,
    setMetricOffset,
    beforeOffset,
    setBeforeOffset: (start: number) => {
      setBeforeOffset(start);
      setBefore("");
      setAfter(after);
      reset();
    },
    afterOffset,
    setAfterOffset: (start: number) => {
      setAfterOffset(start);
      setAfter("");
      setBefore(before);
      reset();
    },
    capture,
    comparison,
  };
}
