import {
  addDays,
  isSchoolDate,
  ModuleLayout,
  monday,
  ResourceLoading,
  today,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";

import { TimetableGrid } from "../../grid/TimetableGrid";
import { TimetableLesson } from "../../grid/TimetableLesson";
import { resources } from "../resources";
import { useTimetableNavigation } from "../useTimetableNavigation";

export function TimetableLoadingView() {
  const { t, i18n } = useTranslation("timetable");
  const [selected] = useQueryValue("den");
  const [step] = useQueryValue("step");
  const navigation = useTimetableNavigation();
  const { selected: mode, manage } = navigation;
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
      <ModuleLayout
        title={t("navigation.title")}
        navigation={tabs}
        className={mode === "manage" ? "timetable-planning-page" : undefined}
      >
        {resource && <ResourceLoading resource={resource} />}
      </ModuleLayout>
    );
  }
  return (
    <ModuleLayout title={t("navigation.title")} navigation={tabs}>
      <TimetableGrid
        label={t("schedule.label")}
        pending
        selectedDay={day}
        days={Array.from(
          { length: [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()) ? 7 : 5 },
          (_, index) => {
            const day = addDays(start, index);
            return {
              id: day,
              label: new Date(`${day}T12:00:00Z`).toLocaleDateString(
                i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ",
                {
                  weekday: "long",
                  timeZone: "Europe/Prague",
                },
              ),
            };
          },
        )}
        periods={Array.from({ length: 8 }, (_, index) => ({
          id: `loading:${index}`,
          position: index + 1,
          start: "",
          end: "",
        }))}
        renderCell={() => <TimetableLesson title="" pending />}
      />
    </ModuleLayout>
  );
}
