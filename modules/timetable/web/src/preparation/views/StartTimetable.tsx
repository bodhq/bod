import type { Row } from "@bod/core";

import {
  Button,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  Stack,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { CircleCheck, CircleDashed } from "lucide-react";

import { CopyPublishedVersion } from "../../planning/versions/components/CopyPublishedVersion";
import { TimetableGuide } from "../../workspace/components/TimetableGuide";
import { usePreparationStatus } from "../hooks/usePreparationStatus";

const requirements = ["cycle", "setup", "groups", "teaching"] as const;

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
  const title = locked
    ? "planner.inputs"
    : missing
      ? "planner.incomplete"
      : onCreate
        ? "planner.emptyDraft"
        : "planner.inputs";
  const description = locked
    ? published
      ? t("planner.frozenInputs", { name: rowLabel(published) })
      : t("planner.lockedHint")
    : needsAdmin
      ? t("loads.askGroups", { year: scope?.interval.label ?? "" })
      : missing
        ? t(`planner.task.${missing}`)
        : t(onCreate ? "planner.emptyDraftHint" : "planner.inputsHint");
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t(title)}
        description={description}
        actions={
          <>
            <TimetableGuide />
            {locked ? (
              <>
                <NavigationButton size="default" onClick={() => onPrepare("versions")}>
                  {t("planner.openTimetable")}
                </NavigationButton>
                {published && onCopied && (
                  <CopyPublishedVersion
                    key={String(published.id)}
                    version={published}
                    onComplete={onCopied}
                  />
                )}
              </>
            ) : !missing && onCreate ? (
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
      <PanelHeader
        level="h3"
        title={t("planner.progress", { completed, total: requirements.length })}
      />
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
      <Stack spacing="compact">
        <PanelHeader level="h3" title={t("planner.optional")} />
        <div className="page-actions">
          <NavigationButton size="default" onClick={() => onPrepare("blocks")}>
            {t("planner.step.blocks")}
          </NavigationButton>
          <NavigationButton size="default" onClick={() => onPrepare("calendar")}>
            {t("planner.step.calendar")}
          </NavigationButton>
        </div>
      </Stack>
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
