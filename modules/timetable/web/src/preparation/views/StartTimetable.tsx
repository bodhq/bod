import {
  Button,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { CircleCheck, CircleDashed } from "lucide-react";

import { TimetableGuide } from "../../workspace/components/TimetableGuide";
import { usePreparationStatus } from "../hooks/usePreparationStatus";

const requirements = ["cycle", "setup", "groups", "teaching"] as const;

export function StartTimetable({
  planId,
  onCreate,
  onPrepare,
}: {
  planId: string;
  onCreate?: () => void;
  onPrepare: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const scope = useRecordScope();
  const { ready, details, loading, error, retry, canOpenGroups } = usePreparationStatus(
    planId,
    false,
  );
  if (loading) return <LoadingState>{t("planner.loading")}</LoadingState>;
  if (error) return <ErrorState title={t("planner.error")} error={error} onRetry={retry} />;
  const missing = requirements.find((id) =>
    id === "groups" ? ready[id] === false : ready[id] !== true,
  );
  const completed = requirements.filter((id) => ready[id] === true).length;
  const needsAdmin = missing === "groups" && !canOpenGroups;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        variant="page"
        title={t(
          missing ? "planner.incomplete" : onCreate ? "planner.emptyDraft" : "planner.inputs",
        )}
        description={
          needsAdmin
            ? t("loads.askGroups", { year: scope?.interval.label ?? "" })
            : missing
              ? t(`planner.task.${missing}`)
              : t(onCreate ? "planner.emptyDraftHint" : "planner.inputsHint")
        }
        actions={
          <>
            <TimetableGuide />
            {!missing && onCreate ? (
              <Button onClick={onCreate}>{t("planner.startDraft")}</Button>
            ) : (
              !needsAdmin && (
                <NavigationButton size="default" onClick={() => onPrepare(missing ?? "versions")}>
                  {missing ? t(`planner.complete.${missing}`) : t("planner.assemble")}
                </NavigationButton>
              )
            )}
          </>
        }
      />
      <h2>{t("planner.progress", { completed, total: requirements.length })}</h2>
      <ul className="ui-plain-list">
        {requirements.map((id) => {
          const state = ready[id];
          const canOpen = id !== "groups" || canOpenGroups;
          const title = t(`planner.step.${id}`);
          return (
            <RecordRow
              key={id}
              title={title}
              metadata={
                <>
                  <InputStatus state={state} />
                  {state !== undefined && <ValueText>{details[id]}</ValueText>}
                </>
              }
              open={
                canOpen
                  ? { label: t("planner.openInput"), onClick: () => onPrepare(id) }
                  : undefined
              }
            />
          );
        })}
      </ul>
      <div className="ui-stack" data-compact="true">
        <h2>{t("planner.optional")}</h2>
        <div className="page-actions">
          <NavigationButton size="default" onClick={() => onPrepare("blocks")}>
            {t("planner.step.blocks")}
          </NavigationButton>
          <NavigationButton size="default" onClick={() => onPrepare("calendar")}>
            {t("planner.step.calendar")}
          </NavigationButton>
        </div>
      </div>
    </Panel>
  );
}

function InputStatus({ state }: { state: boolean | undefined }) {
  const { t } = useTranslation("timetable");
  return (
    <ValueText
      tone={state === true ? "success" : state === false ? "warning" : "neutral"}
      icon={state ? <CircleCheck size={16} /> : <CircleDashed size={16} />}
    >
      {t(
        state === true
          ? "planner.entered"
          : state === false
            ? "planner.toComplete"
            : "planner.unverified",
      )}
    </ValueText>
  );
}
