import type { ReactNode } from "react";
import type { OverviewModel } from "../hooks/useOverview";

import { Panel, PanelHeader, Skeleton, usePermissions, useTranslation } from "@bod/core";

import { OverviewColumns } from "../views/OverviewLayout";
import { DaySchedule } from "./DaySchedule";
import { AttendancePlaceholder } from "./PersonalAttendance";

// stejna kompozice pri cekani na moduly i na potvrzeni vazby rodice
export function PersonalDayPlaceholder({
  display,
  side,
}: {
  display: OverviewModel;
  side?: ReactNode;
}) {
  const { t } = useTranslation("overview");
  const can = usePermissions();
  return (
    <>
      {display.parent && (
        <Panel className="overview-child" surface="card" aria-busy="true">
          <div className="overview-family">
            <Skeleton variant="control" />
            {display.attendance && can("attendance.request") && <Skeleton variant="control" />}
          </div>
        </Panel>
      )}
      <OverviewColumns
        main={display.day && <DaySchedule title={t("day.title")} state={{ status: "loading" }} />}
        side={
          <>
            {!display.parent && side}
            {display.attendance && (
              <Panel surface="card" stack="compact" aria-busy="true">
                <PanelHeader title={t("attendance.title")} description={t("attendance.month")} />
                <AttendancePlaceholder />
              </Panel>
            )}
            {display.parent && side}
          </>
        }
      />
    </>
  );
}
