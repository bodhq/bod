import type { ReactNode } from "react";
import type { OverviewModel } from "../hooks/useOverview";

import { EmptyState, Panel, PanelHeader, useTranslation } from "@bod/core";

import { useOverviewApis } from "../api";
import { usePersonalDay } from "../hooks/usePersonalDay";
import { OverviewColumns } from "../views/OverviewLayout";
import { AttendanceActions } from "./AttendanceActions";
import { PersonalAttendance } from "./PersonalAttendance";
import { PersonalDayPlaceholder } from "./PersonalDayPlaceholder";
import { PersonalSchedule } from "./PersonalSchedule";

type SchoolApi = typeof import("@bod/school");

export function PersonalDay({ side, display }: { side?: ReactNode; display: OverviewModel }) {
  const { school } = useOverviewApis();
  const { t } = useTranslation("overview");
  if (display.parent && !school)
    return (
      <>
        <EmptyState title={t("child.unavailable")} />
        {side}
      </>
    );
  return school ? (
    <SchoolPersonalDay school={school} side={side} display={display} />
  ) : (
    <PersonalDayContent side={side} display={display} />
  );
}

function SchoolPersonalDay({
  school,
  side,
  display,
}: {
  school: SchoolApi;
  side?: ReactNode;
  display: OverviewModel;
}) {
  const selection = school.useChildren();
  const { children } = selection;
  if (selection.parent && children.isEnabled && !children.isFetchedAfterMount && !children.isError)
    return <PersonalDayPlaceholder display={display} side={side} />;
  return (
    <PersonalDayContent
      selection={selection}
      ChildPicker={school.ChildPicker}
      side={side}
      display={display}
    />
  );
}

function PersonalDayContent({
  display,
  selection = null,
  ChildPicker,
  side,
}: {
  display: OverviewModel;
  selection?: ReturnType<SchoolApi["useChildren"]> | null;
  ChildPicker?: SchoolApi["ChildPicker"];
  side?: ReactNode;
}) {
  const model = usePersonalDay(selection, display);
  const { children, parent, student, setSelected, scheduleEnabled, attendanceEnabled } = model;
  return (
    <>
      {parent && children && ChildPicker ? (
        <Panel className="overview-child" surface="card">
          <div className="overview-family">
            {student && children.isSuccess && children.data.length === 1 ? (
              <PanelHeader title={children.data[0]?.name} />
            ) : (
              <ChildPicker
                compact
                query={children}
                value={model.childValue}
                onChange={setSelected}
              />
            )}
            <AttendanceActions model={model} />
          </div>
        </Panel>
      ) : (
        <AttendanceActions model={model} />
      )}
      <OverviewColumns
        main={scheduleEnabled ? <PersonalSchedule model={model} /> : undefined}
        side={
          attendanceEnabled ? (
            <>
              {!parent && side}
              <PersonalAttendance key={student} model={model} />
              {parent && side}
            </>
          ) : (
            side
          )
        }
      />
    </>
  );
}
