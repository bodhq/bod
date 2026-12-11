import { recordQueries, useRecordCatalog, workspaceKey } from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../workspace/usePlanningCommand";
import { versionApi } from "./api";
import { versionQueries } from "./queries";

export function useSnapshotComparison(versionId: string) {
  const { getResource } = useRecordCatalog(),
    command = usePlanningCommand();
  const versions = useQuery(recordQueries.all(getResource("timetable_versions")));
  const [target, setTarget] = useState(""),
    [before, setBefore] = useState(""),
    [after, setAfter] = useState(""),
    [offset, setOffset] = useState(0),
    [metricOffset, setMetricOffset] = useState(0),
    [beforeOffset, setBeforeOffset] = useState(0),
    [afterOffset, setAfterOffset] = useState(0);
  const selected =
    target || String(versions.data?.find((row) => row.id !== versionId)?.id ?? versionId);
  const a = useQuery({
    queryKey: [...workspaceKey, "snapshots", versionId, beforeOffset],
    queryFn: ({ signal }) =>
      versionApi.snapshots({
        path: { version_id: versionId },
        query: { offset: beforeOffset, limit: 20 },
        signal,
      }),
  });
  const b = useQuery({
    queryKey: [...workspaceKey, "snapshots", selected, afterOffset],
    queryFn: ({ signal }) =>
      versionApi.snapshots({
        path: { version_id: selected },
        query: { offset: afterOffset, limit: 20 },
        signal,
      }),
    enabled: !!selected,
  });
  const aOverview = useQuery(versionQueries.overview(versionId)),
    bOverview = useQuery(versionQueries.overview(selected));
  const capture = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string; side: "before" | "after" }) =>
      command(`snapshot:${id}`, revision, {}, (body) =>
        versionApi.snapshot({ path: { version_id: id }, body }),
      ),
    onSuccess: async (row, variables) => {
      await Promise.all([a.refetch(), b.refetch()]);
      if (variables.side === "before") setBefore(row.id);
      else setAfter(row.id);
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
      reset();
    },
    setAfter: (value: string) => {
      setAfter(value);
      reset();
    },
    offset,
    setOffset,
    metricOffset,
    setMetricOffset,
    beforeOffset,
    setBeforeOffset,
    afterOffset,
    setAfterOffset,
    capture,
    comparison,
  };
}
