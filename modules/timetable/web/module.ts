import type { ModuleDefinition } from "@bod/core";

import { CalendarDays } from "lucide-react";

import { timetableBreadcrumbs } from "./breadcrumbs";
import "./i18n";
import { resources, workflows } from "./resources";
import { TimetableLoadingView } from "./views/TimetableLoadingView";

export const definition: ModuleDefinition = {
  id: "timetable",
  loading: TimetableLoadingView,
  navigation: {
    title: "Rozvrh",
    titleKey: { namespace: "timetable", key: "navigation.title" },
    href: "/app/timetable",
    icon: CalendarDays,
  },
  resources,
  workflows,
  breadcrumbs: timetableBreadcrumbs,
  canAccess: (can) => ["timetable.read", "timetable.edit", "timetable.substitute"].some(can),
};
