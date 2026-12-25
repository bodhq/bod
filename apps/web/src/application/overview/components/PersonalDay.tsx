import type { ReactNode } from "react";
import type { OverviewModel } from "../hooks/useOverview";

import { EmptyState, ErrorState, Panel, PanelHeader, useTranslation } from "@bod/core";

import { useOverviewApis } from "../api";
import { usePersonalDay } from "../hooks/usePersonalDay";
import { OverviewColumns } from "../views/OverviewLayout";
import { PersonalAttendance } from "./PersonalAttendance";
import { PersonalSchedule } from "./PersonalSchedule";

type SchoolApi = typeof import("@bod/school");

export function PersonalDay({ side, display }: { side?: ReactNode; display: OverviewModel }) {
  const { school } = useOverviewApis();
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
  const { t } = useTranslation("overview");
  const model = usePersonalDay(selection, display);
  const { children, parent, student, setSelected, scheduleEnabled, attendanceEnabled } = model;
  return (
    <>
      {parent && children && ChildPicker && (!student || children.data?.length !== 1) && (
        <Panel className="overview-child">
          <PanelHeader
            title={t("child.title")}
            actionLayout="inline"
            actions={
              !children.isError &&
              (children.isPending || !!children.data?.length) && (
                <ChildPicker
                  compact
                  query={children}
                  value={model.childValue}
                  onChange={setSelected}
                />
              )
            }
          />
          {children.isError && <ErrorState error={children.error} onRetry={children.refetch} />}
          {children.isSuccess && !children.data.length && <EmptyState title={t("child.empty")} />}
        </Panel>
      )}
      <OverviewColumns
        main={scheduleEnabled ? <PersonalSchedule model={model} /> : undefined}
        side={
          attendanceEnabled ? (
            <>
              {side}
              <PersonalAttendance model={model} />
            </>
          ) : (
            side
          )
        }
      />
    </>
  );
}
