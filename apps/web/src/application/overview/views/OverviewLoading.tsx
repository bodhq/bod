import { ContentColumns, RecordRow } from "@bod/core";

import { ExcuseTasksPanel } from "../components/ExcuseTasks";
import { AttendancePanel } from "../components/PersonalAttendance";
import { SchedulePanel } from "../components/PersonalSchedule";
import { SchoolSetup } from "../components/SchoolSetup";
import { SchoolTasksLoading } from "../components/SchoolTasks";
import { useOverview } from "../hooks/useOverview";
import { OverviewLayout } from "./OverviewLayout";

function PendingSchedule() {
  return (
    <SchedulePanel>
      <ul className="dashboard-list">
        <RecordRow pending />
        <RecordRow pending />
        <RecordRow pending />
      </ul>
    </SchedulePanel>
  );
}

export function OverviewLoading() {
  const overview = useOverview();
  return (
    <div aria-busy="true">
      <div aria-hidden="true" inert>
        <OverviewLayout
          overview={overview}
          personal={
            <ContentColumns>
              <PendingSchedule />
              <AttendancePanel />
            </ContentColumns>
          }
          excuses={<ExcuseTasksPanel />}
          teacher={<PendingSchedule />}
          tasks={<SchoolTasksLoading />}
          records={<SchoolSetup />}
        />
      </div>
    </div>
  );
}
