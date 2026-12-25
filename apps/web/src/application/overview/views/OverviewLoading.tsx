import { Panel, PanelHeader, Skeleton, useTranslation } from "@bod/core";

import { DaySchedule } from "../components/DaySchedule";
import { OverviewList, PendingOverviewRow } from "../components/OverviewList";
import { WeekPlaceholder } from "../components/WeekChart";
import { useOverview } from "../hooks/useOverview";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export function OverviewLoading() {
  const { t } = useTranslation("overview");
  const model = useOverview();
  const day = model.day;
  return (
    <OverviewLayout model={model} loading>
      <div aria-busy="true" className="ui-stack">
        {model.summary && (
          <Panel className="overview-summary">
            <PanelHeader title={t("school.title")} />
            <Skeleton variant="control" />
          </Panel>
        )}
        <OverviewColumns
          main={
            <>
              {day && <DaySchedule title={t("day.title")} state={{ status: "loading" }} />}
              {model.schoolWeek && (
                <Panel className="ui-stack" data-compact>
                  <PanelHeader title={t("week.title")} />
                  <WeekPlaceholder />
                </Panel>
              )}
              {model.hasSchoolTasks && model.records && <PendingPanel title={t("tasks.records")} />}
              {model.drafts && <PendingPanel title={t("tasks.drafts")} />}
              {!model.hasSchoolRecords &&
                !model.pinned.length &&
                !model.available.some(
                  ({ id }) => !model.preferences.values.hidden.includes(id),
                ) && <PendingPanel title={t("account.agendas")} />}
            </>
          }
          side={
            <>
              {model.canDecide && <PendingPanel title={t("excuses.title")} />}
              {model.deadlines && <PendingPanel title={t("work.title")} />}
              {model.teacher && model.records && !day && (
                <PendingPanel title={t("tasks.records")} />
              )}
              {model.sizes && <PendingPanel title={t("school.classSizes")} />}
              {model.attendance && <PendingPanel title={t("attendance.title")} />}
            </>
          }
        />
      </div>
    </OverviewLayout>
  );
}

function PendingPanel({ title }: { title: string }) {
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader title={title} />
      <OverviewList aria-hidden="true">
        <PendingOverviewRow />
        <PendingOverviewRow />
      </OverviewList>
    </Panel>
  );
}
