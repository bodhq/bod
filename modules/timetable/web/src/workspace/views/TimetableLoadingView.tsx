import {
  isSchoolDate,
  LoadingState,
  ModuleLayout,
  monday,
  NavigationButton,
  Skeleton,
  today,
  useAuthUser,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { Printer } from "lucide-react";

import { TimetableGrid } from "../../grid/components/TimetableGrid";
import { TimetableLesson } from "../../grid/components/TimetableLesson";
import { loadingPeriods, scheduleDays } from "../../grid/schedule-periods";
import { ScheduleBar } from "../../schedule/components/ScheduleBar";
import { WeekChanges } from "../../schedule/components/WeekChanges";
import "../../schedule/workspace.css";
import { useTimetableNavigation } from "../hooks/useTimetableNavigation";
import { PlannerLoadingView } from "./PlannerLoadingView";

export function TimetableLoadingView() {
  const { t, i18n } = useTranslation("timetable");
  const [selected] = useQueryValue("den");
  const [view, setView] = useQueryValue("scheduleView");
  const [variant] = useQueryValue("scheduleVariant");
  const navigation = useTimetableNavigation();
  const parent = schoolRole(useAuthUser()) === "parent";
  const { selected: mode, manage, can } = navigation;
  const tabs = manage ? (
    <ViewSwitcher
      label={t("navigation.title")}
      items={navigation.items}
      value={mode}
      onChange={navigation.select}
    />
  ) : undefined;
  const day = isSchoolDate(selected) ? selected : today();
  const start = monday(day);
  if (mode !== "schedule") {
    return (
      <ModuleLayout title={t("navigation.title")} navigation={tabs} variant="wide">
        {mode === "manage" && can("timetable.edit") ? <PlannerLoadingView /> : <LoadingState />}
      </ModuleLayout>
    );
  }
  return (
    <ModuleLayout variant="workspace" title={t("navigation.title")} navigation={tabs}>
      <div className="timetable-workspace ui-safe-inline">
        <TimetableGrid
          workspace
          view={view === "day" ? "day" : "week"}
          onViewChange={setView}
          label={t("schedule.label")}
          pending
          selectedDay={day}
          days={scheduleDays(start, i18n.resolvedLanguage ?? "cs", variant === "regular")}
          weekdaysOnly
          periods={loadingPeriods}
          controls={(daily, mode) => (
            <ScheduleBar
              date={day}
              daily={daily}
              regular={variant === "regular"}
              mode={mode}
              changes={<WeekChanges />}
              printAction={
                <NavigationButton disabled aria-label={t("permanent.open")}>
                  <Printer size={18} />
                </NavigationButton>
              }
            >
              {(parent || can("timetable.edit") || can("timetable.substitute")) && (
                <div className="schedule-picker">
                  <Skeleton variant="control" className="w-full" />
                </div>
              )}
            </ScheduleBar>
          )}
          renderCell={() => <TimetableLesson title="" pending />}
        />
      </div>
    </ModuleLayout>
  );
}
