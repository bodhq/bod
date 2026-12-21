import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  useRecordScope,
  useTranslation,
} from "@bod/core";

import { TimetableGuide } from "../../workspace/components/TimetableGuide";
import { usePreparationStatus } from "../hooks/usePreparationStatus";

export function StartTimetable({
  planId,
  onCreate,
  onPrepare,
}: {
  planId: string;
  onCreate: () => void;
  onPrepare: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const scope = useRecordScope();
  const { ready, loading, error, retry, canOpenGroups } = usePreparationStatus(planId, false);
  if (loading) return <LoadingState>{t("planner.loading")}</LoadingState>;
  if (error) return <ErrorState title={t("planner.error")} error={error} onRetry={retry} />;
  const missing = ["cycle", "groups", "teaching", "setup"].find((id) =>
    id === "groups" ? ready[id] === false : ready[id] !== true,
  );
  if (missing === "groups" && !canOpenGroups)
    return (
      <EmptyState
        title={t("setup.needGroups")}
        description={t("loads.askGroups", { year: scope?.interval.label ?? "" })}
      />
    );
  return (
    <EmptyState
      title={t(missing ? "planner.incomplete" : "planner.emptyDraft")}
      description={t(missing ? "planner.incompleteHint" : "planner.emptyDraftHint")}
      action={
        <div className="page-actions">
          <Button onClick={missing ? () => onPrepare(missing) : onCreate}>
            {t(missing ? "planner.back" : "planner.startDraft")}
          </Button>
          <TimetableGuide />
        </div>
      }
    />
  );
}
