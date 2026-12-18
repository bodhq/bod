import { Panel, PanelHeader, useTranslation } from "@bod/core";

import { DaySchedule } from "../components/DaySchedule";
import { OverviewList, PendingOverviewRow } from "../components/OverviewList";
import { useOverview } from "../hooks/useOverview";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export function OverviewLoading() {
  const { t } = useTranslation("overview");
  const model = useOverview();
  const day = (model.personal || model.teacher) && (model.schedule || model.journal);
  return (
    <OverviewLayout>
      <div aria-busy="true">
        <OverviewColumns
          main={
            day ? (
              <DaySchedule title={t("day.title")} state={{ status: "loading" }} />
            ) : (
              <PendingPanel title={t("account.agendas")} />
            )
          }
          side={
            model.deadlines ? (
              <PendingPanel title={t("work.title")} />
            ) : model.canDecide ? (
              <PendingPanel title={t("excuses.title")} />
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
