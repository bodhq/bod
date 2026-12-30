import { navigationTitle, useAuthUser, usePermissions, useTranslation } from "@bod/core";
import { useContext } from "react";

import { ModuleCatalog } from "../../catalog";
import { defaultWidgets, widgetCatalog } from "../widgets/catalog";
import { useOverviewPreferences } from "./useOverviewPreferences";

export type OverviewModel = ReturnType<typeof useOverview>;

export function useOverview() {
  const { modules, hideSchool, hideExcuses } = useContext(ModuleCatalog);
  const user = useAuthUser();
  const can = usePermissions();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const teacher =
    !personal && (role === "teacher" || (can("classbook.write") && !can("classbook.manage")));
  const has = (id: string) => modules.some((module) => module.id === id);
  const schedule = has("timetable") && can("timetable.read");
  const schoolWeek =
    !personal && !teacher && schedule && (can("timetable.edit") || can("timetable.substitute"));
  const journal = has("classbook") && can("classbook.read");
  const excuses = !hideExcuses && has("classbook") && can("attendance.excuse");
  const deadlines =
    can("profile.self.read") &&
    ((has("forms") && can("forms.respond")) || (has("assignments") && can("assignments.submit")));
  const { t } = useTranslation("overview");
  const preferences = useOverviewPreferences(user?.id, user?.active_role);
  const { hidden, pins } = preferences.values;
  const school = !teacher && !personal;
  const hasSchoolRecords = school && has("school") && (can("school.manage") || can("roles.manage"));
  const schoolStats = hasSchoolRecords && can("school.manage");
  const available = [
    {
      id: "day",
      label: t("day.title"),
      enabled: personal ? schedule : teacher && (schedule || journal),
    },
    { id: "attendance", label: t("attendance.title"), enabled: personal && journal },
    {
      id: "records",
      label: t("tasks.records"),
      enabled:
        journal &&
        (teacher
          ? ["classbook.write", "classbook.manage", "attendance.mark"].some(can)
          : school && can("classbook.manage")),
    },
    { id: "deadlines", label: t("work.title"), enabled: deadlines },
    { id: "excuses", label: t("excuses.title"), enabled: !personal && excuses },
    { id: "week", label: t("week.title"), enabled: schoolWeek },
    {
      id: "drafts",
      label: t("tasks.drafts"),
      enabled: school && has("timetable") && can("timetable.edit"),
    },
    { id: "summary", label: t("school.title"), enabled: schoolStats },
    { id: "sizes", label: t("school.classSizes"), enabled: schoolStats },
  ].filter((item) => item.enabled);
  const visible = (id: string) => available.some((item) => item.id === id) && !hidden.includes(id);
  const links = modules
    .filter((module) => !(hideSchool && module.id === "school") && module.canAccess(can, role))
    .map((module) => ({
      ...module.navigation,
      id: module.id,
      title: navigationTitle(module.navigation, personal),
    }));
  const catalog = widgetCatalog(
    can,
    links.map((item) => item.id),
    personal,
    role === "parent",
  );
  const widgets = (preferences.values.widgets ?? defaultWidgets(catalog, personal, teacher)).filter(
    (item) => catalog.includes(item.id),
  );
  const pinned = pins.flatMap((id) => links.filter((item) => item.id === id));
  const split =
    available.some(
      ({ id }) => ["week", "day", "drafts"].includes(id) || (!teacher && id === "records"),
    ) &&
    (hasSchoolRecords ||
      available.some(
        ({ id }) =>
          ["attendance", "deadlines", "sizes"].includes(id) || (teacher && id === "records"),
      ));
  const day = visible("day");
  const attendance = visible("attendance");
  const records = visible("records");
  const week = visible("week");
  const drafts = visible("drafts");
  const canDecide = visible("excuses");
  const work = visible("deadlines");
  const hasSchoolTasks = school && (records || drafts);
  const dashboard = hasSchoolRecords || hasSchoolTasks || week;
  // stejna volba obsahu pri nacitani modulu i po nacteni dat
  const view: "personal" | "teacher" | "school" | "tasks" | "agendas" =
    personal && (day || attendance)
      ? "personal"
      : teacher && (day || records)
        ? "teacher"
        : dashboard
          ? "school"
          : canDecide || work
            ? "tasks"
            : "agendas";
  return {
    catalog,
    widgets,
    split,
    preferences,
    available,
    links,
    pinned,
    personal,
    teacher,
    parent: role === "parent",
    view,
    day,
    attendance,
    records,
    schoolWeek: week,
    deadlines: work,
    canDecide,
    drafts,
    summary: visible("summary"),
    sizes: visible("sizes"),
    setupFirst: hasSchoolRecords && (!schoolStats || (!week && !hasSchoolTasks)),
    needsSchoolAccess: hasSchoolRecords && !schoolStats,
    hasSchoolRecords,
    hasSchoolTasks,
  };
}
