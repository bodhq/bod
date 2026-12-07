import type { ModuleDefinition } from "@bod/core";

import { GraduationCap } from "lucide-react";

import "./i18n";
import { resources, workflows } from "./resources";

export const definition: ModuleDefinition = {
  id: "school",
  navigation: {
    title: "Škola",
    titleKey: { namespace: "school", key: "navigation.title" },
    href: "/app/school",
    icon: GraduationCap,
  },
  resources,
  workflows,
  canAccess: (can) => can("school.manage"),
};
