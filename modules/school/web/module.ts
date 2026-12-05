import type { ModuleDefinition } from "@bod/core";

import { GraduationCap } from "lucide-react";

import { resources, workflows } from "./resources";

export const definition: ModuleDefinition = {
  id: "school",
  navigation: { title: "Škola", href: "/app/school", icon: GraduationCap },
  resources,
  workflows,
  canAccess: (can) => can("school.manage"),
};
