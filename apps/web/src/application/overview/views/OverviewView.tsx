"use client";

import { ModuleLayout } from "@/core/ui/layout/Page";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import "@/modules/classbook/classbook.css";

import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolLandscape } from "../components/SchoolLandscape";
import { SchoolTasks } from "../components/SchoolTasks";
import { TeacherDay } from "../components/TeacherDay";
import { useOverview } from "../hooks/useOverview";
import "../overview.css";

export default function OverviewView() {
  const overview = useOverview();
  return (
    <ModuleLayout title={overview.title}>
      <div className="ui-stack dashboard">
        {overview.personal ? (
          <PersonalDay />
        ) : (
          <>
            {overview.teacher ? (
              <div className="dashboard-columns">
                {overview.canDecide && <ExcuseTasks />}
                <TeacherDay />
              </div>
            ) : overview.canDecide ? (
              <ExcuseTasks />
            ) : null}
            {overview.hasSchoolTasks && <SchoolTasks />}
            {overview.hasSchoolRecords && <SchoolLandscape />}
            {!overview.teacher &&
              !overview.hasSchoolTasks &&
              !overview.hasSchoolRecords &&
              !overview.canDecide && (
                <Panel>
                  <PanelHeader
                    title="Váš účet je připraven"
                    description="Dostupné školní agendy najdete v hlavní navigaci. Přístup přiděluje správce školy."
                  />
                </Panel>
              )}
          </>
        )}
      </div>
    </ModuleLayout>
  );
}
