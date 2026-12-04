import type { ModuleDefinition } from "@/core/modules/contracts";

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
