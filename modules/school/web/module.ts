import type { ModuleDefinition } from "@bod/core";

import { GraduationCap } from "lucide-react";

import "./i18n";
import { resources, workflows } from "./resources";
import { schoolRole } from "./roles";
import { SchoolLoadingView } from "./views/SchoolLoadingView";

export const definition: ModuleDefinition = {
  id: "school",
  loading: SchoolLoadingView,
  audience: schoolRole,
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
