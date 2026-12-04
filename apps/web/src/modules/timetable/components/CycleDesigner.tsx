"use client";
import type { Row } from "@/core/records/types";

import { useQueries } from "@tanstack/react-query";

import { useRecordCatalog } from "@/core/records/catalog";
import { recordQueries } from "@/core/records/queries";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";

import { CycleSequenceEditor } from "./CycleSequenceEditor";

export function CycleDesigner({
  plan,
  onDirtyChange,
}: {
  plan: Row;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { getResource } = useRecordCatalog();
  const queries = useQueries({
    queries: ["teaching_cycle_weeks", "teaching_cycle_steps"].map((id) =>
      recordQueries.all(getResource(id)),
    ),
  });
  if (queries.some((query) => query.isPending))
    return <LoadingState>Načítám uspořádání týdnů…</LoadingState>;
  if (queries.some((query) => query.isError))
    return (
      <ErrorState
        error={queries.find((query) => query.isError)?.error}
        onRetry={() => Promise.all(queries.map((query) => query.refetch()))}
      />
    );
  const weeks = (queries[0]?.data ?? [])
    .filter((row) => row.teaching_plan_id === plan.id)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const steps = (queries[1]?.data ?? []).filter((row) => row.teaching_plan_id === plan.id);
  return (
    <CycleSequenceEditor
      key={String(plan.id)}
      plan={plan}
      weeks={weeks}
      steps={steps}
      onDirtyChange={onDirtyChange}
    />
  );
}
