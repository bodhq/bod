import type { ModuleDefinition } from "@bod/core";

import { BookOpen } from "lucide-react";

import "./i18n";
import { classbookBreadcrumbs, classbookViews } from "./navigation";
import { resources, workflows } from "./resources";
import { ClassbookLoadingView } from "./views/ClassbookLoadingView";

export const definition: ModuleDefinition = {
  id: "classbook",
  loading: ClassbookLoadingView,
  navigation: {
    title: "Třídnice",
    titleKey: { namespace: "classbook", key: "navigation.title" },
    personalTitle: "Docházka",
    personalTitleKey: { namespace: "classbook", key: "navigation.personal" },
    href: "/app/classbook",
    icon: BookOpen,
  },
  resources,
  workflows,
  breadcrumbs: classbookBreadcrumbs,
  canAccess: (can, role) => classbookViews(can, role).length > 0,
};
