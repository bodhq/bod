import type { ScheduleBellSchedule } from "../../schedule/api";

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
import { useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";

import { TimetableGrid } from "../../grid/components/TimetableGrid";
import { TimetableLesson } from "../../grid/components/TimetableLesson";
import { pendingPeriods, scheduleDays } from "../../grid/schedule-periods";
import { bellKey } from "../../schedule/bell-key";
import { ScheduleBar } from "../../schedule/components/ScheduleBar";
import { WeekChanges } from "../../schedule/components/WeekChanges";
import "../../schedule/workspace.css";
import { WorkspaceNavigation } from "../components/WorkspaceNavigation";
import { useTimetableNavigation } from "../hooks/useTimetableNavigation";
import {
  availableTimetableItem,
  dailySection,
  dailySections,
  personalRequests,
} from "../navigation";
import "../visuals.css";
import { PlannerLoadingView } from "./PlannerLoadingView";

export function TimetableLoadingView() {
  const { t, i18n } = useTranslation("timetable");
  const [selected] = useQueryValue("den");
  const [view, setView] = useQueryValue("scheduleView");
  const [variant] = useQueryValue("scheduleVariant");
  const [changesTab] = useQueryValue("changesTab");
  const navigation = useTimetableNavigation();
  const cache = useQueryClient();
  const user = useAuthUser();
  const parent = schoolRole(user) === "parent";
  const { selected: mode, manage, can } = navigation;
  const ownRequests =
    (user?.active_context ?? user?.active_role) === "teacher" && can("timetable.read");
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
    const activeChange = dailySection(changesTab, can, ownRequests);
    const personal = personalRequests(can, ownRequests);
    return (
      <ModuleLayout title={t("navigation.title")} navigation={tabs} variant="wide">
        {mode === "manage" && can("timetable.edit") ? (
          <PlannerLoadingView />
        ) : (
          <div className="ui-stack substitution-workspace">
            <div inert>
              <WorkspaceNavigation
                label={t(personal ? "requests.title" : "navigation.changes")}
                items={dailySections
                  .filter((item) => availableTimetableItem(item, can, ownRequests))
                  .map((item) => ({
                    title: t(item.titleKey),
                    icon: item.icon,
                    href: `/app/timetable?view=changes&changesTab=${item.id}`,
                    isActive: () => item.id === activeChange,
                  }))}
              />
            </div>
            <LoadingState layout="list" />
          </div>
        )}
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
          periods={
            parent || !can("timetable.read") || variant === "regular"
              ? []
              : pendingPeriods(cache.getQueryData<ScheduleBellSchedule[]>(bellKey(start)))
          }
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
