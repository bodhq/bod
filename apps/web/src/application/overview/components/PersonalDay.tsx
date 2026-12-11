import {
  ContentColumns,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  useTranslation as useModuleTranslation,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { usePersonalDay } from "../hooks/usePersonalDay";
import { PersonalAttendance } from "./PersonalAttendance";
import { PersonalSchedule } from "./PersonalSchedule";

export function PersonalDay() {
  useModuleTranslation("application");
  const {
    school: { ChildPicker },
  } = useOverviewApis();
  const model = usePersonalDay();
  const { parent, children, student, setSelected, can } = model;
  if (parent && !can("classbook.read"))
    return (
      <Panel>
        <EmptyState
          title={moduleI18n.t("application:copy.theChildSOverviewIsUnavailable")}
          description={moduleI18n.t("application:copy.askASchoolAdministratorForAccessTo")}
        />
      </Panel>
    );
  if (parent && children.isPending)
    return <LoadingState>{moduleI18n.t("application:copy.loadingChildren")}</LoadingState>;
  if (parent && children.isError)
    return (
      <ErrorState
        title={moduleI18n.t("application:copy.couldNotLoadChildren")}
        error={children.error}
        onRetry={() => children.refetch()}
      />
    );
  if (!student)
    return (
      <Panel>
        <EmptyState
          title={moduleI18n.t("application:copy.noChildIsLinkedToThisAccount")}
          description={moduleI18n.t("application:copy.aSchoolAdministratorCanSetUpThe")}
        />
      </Panel>
    );
  return (
    <div className="ui-stack">
      {parent && (
        <Panel>
          <ChildPicker value={student} query={children} onChange={setSelected} />
        </Panel>
      )}
      <ContentColumns>
        <PersonalSchedule model={model} />
        <PersonalAttendance model={model} />
      </ContentColumns>
      {!can("timetable.read") && !can("classbook.read") && (
        <Panel>
          <EmptyState
            title={moduleI18n.t("application:copy.aSchoolOverviewIsNotAvailableFor")}
            description={moduleI18n.t(
              "application:copy.aSchoolAdministratorGrantsAccessToTimetables",
            )}
          />
        </Panel>
      )}
    </div>
  );
}
