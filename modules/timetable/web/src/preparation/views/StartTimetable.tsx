import type { Row } from "@bod/core";

import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  InlineNotice,
  LoadingState,
  PanelHeader,
  ProgressMeter,
  RecordRow,
  Stack,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";

import { LockedPlanNotice } from "../components/LockedPlanNotice";
import { PreparationOverview, requirements } from "../components/PreparationOverview";
import { usePreparationStatus } from "../hooks/usePreparationStatus";

export function StartTimetable({
  planId,
  locked = false,
  published,
  onCopied,
  onCreate,
  onPrepare,
}: {
  planId: string;
  locked?: boolean;
  published?: Row;
  onCopied?: (created: Row) => void;
  onCreate?: () => void;
  onPrepare: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const scope = useRecordScope();
  const { ready, details, loading, error, retry, canOpenGroups } = usePreparationStatus(planId);
  if (error) return <ErrorState title={t("planner.error")} error={error} onRetry={retry} />;
  const missing = requirements.find((id) =>
    id === "groups" ? ready[id] === false : ready[id] !== true,
  );
  const completed = requirements.filter((id) => ready[id] === true).length;
  const needsAdmin = missing === "groups" && !canOpenGroups;
  const progress = t("planner.progress", { completed, total: requirements.length });
  const next = locked || loading ? undefined : missing;
  if (onCreate) {
    if (loading) return <LoadingState layout="list" />;
    const needsInputs = locked || !!missing;
    return (
      <EmptyState
        title={t(needsInputs ? "planner.checkInputs" : "planner.emptyDraft")}
        description={t(
          locked
            ? "planner.lockedHint"
            : missing
              ? "planner.incompleteHint"
              : "planner.emptyDraftHint",
        )}
        action={
          <Button onClick={needsInputs ? () => onPrepare("prepare") : onCreate}>
            {t(needsInputs ? "planner.openOverview" : "planner.startDraft")}
          </Button>
        }
      />
    );
  }
  if (loading) return <PreparationOverview />;
  return (
    <PreparationOverview
      onPrepare={onPrepare}
      progress={<ValueText>{progress}</ValueText>}
      summary={
        locked ? (
          <LockedPlanNotice published={published} onCopied={onCopied} onPrepare={onPrepare} />
        ) : !missing ? (
          <InlineNotice
            kind="ready"
            title={t("planner.prepared")}
            description={t("planner.inputsHint")}
            actions={<Button onClick={() => onPrepare("versions")}>{t("planner.assemble")}</Button>}
          />
        ) : undefined
      }
    >
      <ProgressMeter value={completed} max={requirements.length} label={progress} />
      <ul className="ui-flat-list">
        {requirements.map((id) => {
          const state = ready[id];
          const canOpen = id !== "groups" || canOpenGroups;
          const name = t(`planner.step.${id}`);
          if (next === id)
            return (
              <li key={id} className="preparation-next">
                <Stack spacing="label">
                  <ValueText emphasis>{t("planner.nextInput")}</ValueText>
                  <PanelHeader
                    title={name}
                    level="h3"
                    description={
                      needsAdmin
                        ? t("loads.askGroups", { year: scope?.interval.label ?? "" })
                        : t(`planner.task.${id}`)
                    }
                  />
                </Stack>
                {canOpen && (
                  <Button onClick={() => onPrepare(id)}>{t(`planner.complete.${id}`)}</Button>
                )}
              </li>
            );
          return (
            <RecordRow
              key={id}
              title={name}
              badge={
                <Badge
                  kind="status"
                  tone={state === true ? "success" : state === false ? "neutral" : "warning"}
                >
                  {t(
                    state === true
                      ? "planner.entered"
                      : state === false
                        ? "planner.toComplete"
                        : "planner.unverified",
                  )}
                </Badge>
              }
              metadata={state !== undefined ? <ValueText>{details[id]}</ValueText> : undefined}
              open={
                canOpen
                  ? { label: t("planner.openInput"), onClick: () => onPrepare(id) }
                  : undefined
              }
            />
          );
        })}
      </ul>
    </PreparationOverview>
  );
}
