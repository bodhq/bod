import type { ReactNode } from "react";

import {
  Panel,
  PanelHeader,
  RecordRow,
  Skeleton,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";

import { TimetableGuide } from "../../workspace/components/TimetableGuide";

const additional = ["calendar", "blocks"] as const;
export const requirements = ["cycle", "setup", "groups", "teaching"] as const;

export function PreparationOverview({
  children,
  summary,
  onPrepare,
  progress,
}: {
  children?: ReactNode;
  progress?: ReactNode;
  summary?: ReactNode;
  onPrepare?: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  return (
    <Stack aria-busy={!children}>
      <PanelHeader
        variant="page"
        actionLayout="fixed"
        title={t("planner.incomplete")}
        description={t("planner.incompleteHint")}
        actions={<TimetableGuide compact />}
      />
      {summary}
      <div className="preparation-directory">
        <Panel surface="card" stack="compact">
          <div className="planner-progress">
            <PanelHeader title={t("planner.required")} />
            {progress ?? <Skeleton variant="value" />}
          </div>
          {children ?? (
            <>
              <Skeleton />
              <ul className="ui-flat-list">
                {requirements.map((id) => (
                  <RecordRow key={id} pending />
                ))}
              </ul>
            </>
          )}
        </Panel>
        <Panel surface="card" stack="compact">
          <PanelHeader title={t("planner.additional")} />
          <ul className="ui-flat-list">
            {additional.map((id) => (
              <RecordRow
                key={id}
                title={t(`planner.step.${id}`)}
                open={
                  onPrepare
                    ? { label: t("planner.openInput"), onClick: () => onPrepare(id) }
                    : undefined
                }
                pending={!onPrepare}
              >
                <SupportingText>{t(`planner.extra.${id}`)}</SupportingText>
              </RecordRow>
            ))}
          </ul>
        </Panel>
      </div>
    </Stack>
  );
}
