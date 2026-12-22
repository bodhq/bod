import {
  Button,
  ErrorState,
  LoadingState,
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

const requirements = ["cycle", "groups", "teaching", "setup"] as const;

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
  const { ready, loading, error, retry, canOpenGroups } = usePreparationStatus(planId, false);
  if (loading) return <LoadingState>{t("planner.loading")}</LoadingState>;
  if (error) return <ErrorState title={t("planner.error")} error={error} onRetry={retry} />;
  const missing = requirements.find((id) =>
    id === "groups" ? ready[id] === false : ready[id] !== true,
  );
  const needsAdmin = missing === "groups" && !canOpenGroups;
  return (
    <Panel className="ui-stack">
      <PanelHeader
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
            {!needsAdmin && (
              <Button
                onClick={
                  missing ? () => onPrepare(missing) : (onCreate ?? (() => onPrepare("versions")))
                }
              >
                {missing
                  ? t(`planner.complete.${missing}`)
                  : t(onCreate ? "planner.startDraft" : "planner.step.versions")}
              </Button>
            )}
          </>
        }
      />
      <ul className="ui-plain-list">
        {requirements.map((id) => {
          const state = ready[id];
          const canOpen = id !== "groups" || canOpenGroups;
          const title = t(`planner.step.${id}`);
          return canOpen ? (
            <RecordRow
              key={id}
              title={title}
              metadata={<InputStatus state={state} />}
              open={{ label: t("planner.openInput"), onClick: () => onPrepare(id) }}
            />
          ) : (
            <RecordRow key={id} title={title} metadata={<InputStatus state={state} />} />
          );
        })}
      </ul>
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
