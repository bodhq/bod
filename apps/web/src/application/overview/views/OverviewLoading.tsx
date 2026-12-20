import { Panel, PanelHeader, Skeleton, useTranslation } from "@bod/core";

import { DaySchedule } from "../components/DaySchedule";
import { OverviewList, PendingOverviewRow } from "../components/OverviewList";
import { WeekPlaceholder } from "../components/WeekChart";
import { useOverview } from "../hooks/useOverview";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export function OverviewLoading() {
  const { t } = useTranslation("overview");
  const model = useOverview();
  const day = (model.personal || model.teacher) && (model.schedule || model.journal);
  return (
    <OverviewLayout>
      <div aria-busy="true" className="ui-stack">
        {model.hasSchoolRecords && (
          <Panel className="ui-stack" data-compact>
            <PanelHeader title={t("school.title")} />
            <Skeleton variant="control" />
          </Panel>
        )}
        <OverviewColumns
          main={
            day ? (
              <DaySchedule title={t("day.title")} state={{ status: "loading" }} />
            ) : model.schoolWeek ? (
              <Panel className="ui-stack" data-compact>
                <PanelHeader title={t("week.title")} />
                <WeekPlaceholder />
              </Panel>
            ) : (
              <PendingPanel title={t("account.agendas")} />
            )
          }
          side={
            model.deadlines ? (
              <PendingPanel title={t("work.title")} />
            ) : model.canDecide ? (
              <PendingPanel title={t("excuses.title")} />
            ) : model.personal && model.journal ? (
              <PendingPanel title={t("attendance.title")} />
            ) : undefined
          }
        />
      </div>
    </OverviewLayout>
  );
}

function PendingPanel({ title }: { title: string }) {
  return (
    <Panel className="ui-stack">
      <PanelHeader title={title} />
      <OverviewList aria-hidden="true">
        <PendingOverviewRow />
        <PendingOverviewRow />
      </OverviewList>
    </Panel>
  );
}
