import {
  isSchoolDate,
  ModuleLayout,
  monday,
  ResourceLoading,
  Skeleton,
  today,
  useAuthUser,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { schoolRole } from "@bod/school";

import { TimetableGrid } from "../../grid/components/TimetableGrid";
import { TimetableLesson } from "../../grid/components/TimetableLesson";
import { loadingPeriods, scheduleDays } from "../../grid/schedule-periods";
import "../../schedule/workspace.css";
import { useTimetableNavigation } from "../hooks/useTimetableNavigation";
import { resources } from "../resources";

export function TimetableLoadingView() {
  const { t, i18n } = useTranslation("timetable");
  const [selected] = useQueryValue("den");
  const [view] = useQueryValue("scheduleView");
  const [variant] = useQueryValue("scheduleVariant");
  const [step] = useQueryValue("step");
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
    const resource = resources.find(
      (item) =>
        item.id ===
        (mode === "changes"
          ? "lesson_occurrences"
          : step === "versions"
            ? "timetable_versions"
            : "teaching_plans"),
    );
    return (
      <ModuleLayout title={t("navigation.title")} navigation={tabs} variant="wide">
        {resource && <ResourceLoading resource={resource} />}
      </ModuleLayout>
    );
  }
  return (
    <ModuleLayout variant="workspace" title={t("navigation.title")} navigation={tabs}>
      <div className="timetable-workspace ui-safe-inline">
        <TimetableGrid
          workspace
          view={view === "day" ? "day" : "week"}
          label={t("schedule.label")}
          pending
          selectedDay={day}
          days={scheduleDays(
            start,
            i18n.resolvedLanguage ?? "cs",
            variant !== "regular",
            variant === "regular",
          )}
          weekdaysOnly
          periods={loadingPeriods}
          controls={(daily) => (
            <div className="schedule-tools" data-day-only={daily || undefined}>
              <div className="schedule-period">
                <Skeleton variant="control" className="col-span-full w-full" />
              </div>
              {(parent || can("timetable.edit") || can("timetable.substitute")) && (
                <div className="schedule-picker">
                  <Skeleton variant="control" className="w-full" />
                </div>
              )}
              <div className="schedule-modes">
                <Skeleton variant="control" />
              </div>
            </div>
          )}
          renderCell={() => <TimetableLesson title="" pending />}
        />
      </div>
    </ModuleLayout>
  );
}
