import type { Row } from "@bod/core";

import {
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  recordQueries,
  useTranslation as useModuleTranslation,
  useRecordCatalog,
} from "@bod/core";
import { useQueries } from "@tanstack/react-query";

import { CycleSequenceEditor } from "../components/CycleSequenceEditor";

export function CycleDesigner({
  plan,
  onDirtyChange,
  onSaved,
}: {
  plan: Row;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
}) {
  useModuleTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const queries = useQueries({
    queries: ["teaching_cycle_weeks", "teaching_cycle_steps"].map((id) =>
      recordQueries.all(getResource(id)),
    ),
  });
  if (queries.some((query) => query.isPending))
    return (
      <LoadingState layout="detail">
        {moduleI18n.t("timetable:copy.loadingTheWeekSequence")}
      </LoadingState>
    );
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
      onSaved={onSaved}
    />
  );
}
