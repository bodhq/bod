import type { ModuleDefinition } from "@bod/core";

import { CalendarDays } from "lucide-react";

import { timetableBreadcrumbs } from "./breadcrumbs";
import { resources, workflows } from "./resources";

export const definition: ModuleDefinition = {
  id: "timetable",
  navigation: { title: "Rozvrh", href: "/app/timetable", icon: CalendarDays },
  resources,
  workflows,
  breadcrumbs: timetableBreadcrumbs,
  canAccess: (can) => ["timetable.read", "timetable.edit", "timetable.substitute"].some(can),
};
