import type { ReactNode } from "react";
import type { useOverview } from "../hooks/useOverview";

import { ContentColumns, ModuleLayout, Panel, PanelHeader, useTranslation } from "@bod/core";

export function OverviewLayout({
  overview,
  personal,
  excuses,
  teacher,
  tasks,
  records,
}: {
  overview: ReturnType<typeof useOverview>;
  personal: ReactNode;
  excuses: ReactNode;
  teacher: ReactNode;
  tasks: ReactNode;
  records: ReactNode;
}) {
  const { t } = useTranslation("overview");
  return (
    <ModuleLayout title={overview.title}>
      <div className="ui-stack dashboard">
        {overview.personal ? (
          personal
        ) : (
          <>
            {!overview.teacher && records}
            {overview.teacher ? (
              <ContentColumns>
                {overview.canDecide && excuses}
                {teacher}
              </ContentColumns>
            ) : overview.canDecide ? (
              excuses
            ) : null}
            {overview.hasSchoolTasks && tasks}
            {!overview.teacher &&
              !overview.hasSchoolTasks &&
              !overview.hasSchoolRecords &&
              !overview.canDecide && (
                <Panel>
                  <PanelHeader title={t("account.ready")} description={t("account.description")} />
                </Panel>
              )}
          </>
        )}
      </div>
    </ModuleLayout>
  );
}
