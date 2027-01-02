import type { ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { CalendarDays } from "lucide-react";

import "./i18n";
import { timetableBreadcrumbs } from "./workspace/breadcrumbs";
import { timetableSections } from "./workspace/command-sections";
import { resources, workflows } from "./workspace/resources";
import { TimetableLoadingView } from "./workspace/views/TimetableLoadingView";

export const definition: ModuleDefinition = {
  id: "timetable",
  permissionNotes: {
    "timetable.edit": {
      message: { namespace: "timetable", key: "access.manageOnly" },
      unless: "timetable.read",
    },
  },
  loading: TimetableLoadingView,
  navigation: {
    sections: timetableSections,
    get title() {
      return moduleI18n.t("timetable:copy.timetable");
    },
    titleKey: { namespace: "timetable", key: "navigation.title" },
    href: "/app/timetable",
    icon: CalendarDays,
  },
  resources,
  workflows,
  breadcrumbs: timetableBreadcrumbs,
  canAccess: (can) =>
    [
      "timetable.read",
      "timetable.edit",
      "timetable.substitute",
      "timetable.extra.request",
      "timetable.extra.review",
    ].some(can),
};
