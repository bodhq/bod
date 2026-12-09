import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  Skeleton,
  useTranslation,
} from "@bod/core";

import { preparationTasks, steps } from "../../workspace/planner-navigation";
import { TimetableGuide } from "../../workspace/TimetableGuide";
import { usePreparationStatus } from "../usePreparationStatus";

export function PlannerPreparation({
  planId,
  plansLoading,
  onOpen,
  onCreatePlan,
}: {
  planId: string;
  plansLoading: boolean;
  onOpen: (step: string) => void;
  onCreatePlan: () => void;
}) {
  const { t } = useTranslation("timetable");
  const { ready, canOpenGroups, loading, error, retry } = usePreparationStatus(
    planId,
    plansLoading,
  );
  const next = preparationTasks.find((task) => ready[task.id] !== true);
  const nextStep = steps.find((step) => step.id === next?.id);
  const open = (id: string) => (id === "plans" && !planId ? onCreatePlan() : onOpen(id));
  if (!plansLoading && !planId)
    return (
      <EmptyState
        title={t("planner.needPlan")}
        description={t("planner.needPlanHint")}
        action={
          <div className="page-actions">
            <Button onClick={onCreatePlan}>{t("planner.createPlan")}</Button>
            <TimetableGuide />
          </div>
        }
      />
    );
  return (
    <section className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("workspace.preparationTitle")}
          description={t("workspace.preparationHint")}
          actions={
            <div className="page-actions">
              <TimetableGuide />
              <Button
                disabled={loading || !!error || (next?.id === "groups" && !canOpenGroups)}
                onClick={() => (next ? open(next.id) : onOpen("versions"))}
              >
                {!planId
                  ? t("planner.createPlan")
                  : nextStep
                    ? t("planner.next", { step: t(nextStep.titleKey) })
                    : t("planner.assemble")}
              </Button>
            </div>
          }
        />
        {error && <ErrorState title={t("planner.error")} error={error} onRetry={retry} />}
        <ol className="ui-plain-list" aria-label={t("planner.checklist")}>
          {preparationTasks
            .filter((task) => task.id !== "plans")
            .map((task, index) => {
              const item = steps.find((step) => step.id === task.id);
              if (!item) return null;
              const allowed = task.id !== "groups" || canOpenGroups;
              return (
                <RecordRow
                  key={task.id}
                  title={t("planner.numberedTask", { position: index + 1, task: t(item.titleKey) })}
                  metadata={
                    loading ? (
                      <Skeleton variant="badge" />
                    ) : (
                      <Badge kind="status" tone={ready[task.id] === false ? "warning" : "neutral"}>
                        {t(
                          ready[task.id] === true
                            ? "planner.dataPresent"
                            : ready[task.id] === false
                              ? "planner.dataMissing"
                              : "planner.notChecked",
                        )}
                      </Badge>
                    )
                  }
                  actions={
                    <Button
                      variant="secondary"
                      aria-label={t("planner.openTask", { task: t(item.titleKey) })}
                      disabled={loading || !allowed}
                      onClick={() => open(task.id)}
                    >
                      {t(ready[task.id] === false ? "planner.completeTask" : "planner.editTask")}
                    </Button>
                  }
                >
                  <p>{t(task.descriptionKey)}</p>
                  {!allowed && <p>{t("planner.groupsPermissionHint")}</p>}
                </RecordRow>
              );
            })}
        </ol>
        <p className="text-sm text-(--color-muted-foreground)">{t("planner.readinessHint")}</p>
      </Panel>
    </section>
  );
}

export function StartTimetable({
  planId,
  onCreate,
  onPrepare,
}: {
  planId: string;
  onCreate: () => void;
  onPrepare: () => void;
}) {
  const { t } = useTranslation("timetable");
  const { ready, loading, error, retry } = usePreparationStatus(planId, false);
  if (loading) return <LoadingState>{t("planner.loading")}</LoadingState>;
  if (error) return <ErrorState title={t("planner.error")} error={error} onRetry={retry} />;
  const missing =
    ["cycle", "teaching", "setup"].some((id) => ready[id] !== true) || ready.groups === false;
  return (
    <EmptyState
      title={t(missing ? "planner.incomplete" : "planner.emptyDraft")}
      description={t(missing ? "planner.incompleteHint" : "planner.emptyDraftHint")}
      action={
        <div className="page-actions">
          <Button onClick={missing ? onPrepare : onCreate}>
            {t(missing ? "planner.back" : "planner.startDraft")}
          </Button>
          <TimetableGuide />
        </div>
      }
    />
  );
}
