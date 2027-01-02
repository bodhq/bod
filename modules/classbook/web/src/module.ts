import type { ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { BookOpen } from "lucide-react";

import "./i18n";
import { classbookBreadcrumbs, classbookViews } from "./workspace/navigation";
import { resources, workflows } from "./workspace/resources";
import { ClassbookLoadingView } from "./workspace/views/ClassbookLoadingView";

export const definition: ModuleDefinition = {
  id: "classbook",
  permissionNotes: {
    "classbook.manage": {
      message: { namespace: "classbook", key: "journal.roleDraft" },
      unless: "classbook.write",
    },
  },
  loading: ClassbookLoadingView,
  navigation: {
    sections: (can, role) =>
      classbookViews(can, role).map(({ id, title }) => ({ title, query: { view: id } })),
    get title() {
      return moduleI18n.t("classbook:copy.classRegister");
    },
    titleKey: { namespace: "classbook", key: "navigation.title" },
    get personalTitle() {
      return moduleI18n.t("classbook:copy.attendance3");
    },
    personalTitleKey: { namespace: "classbook", key: "navigation.personal" },
    href: "/app/classbook",
    icon: BookOpen,
  },
  resources,
  workflows,
  breadcrumbs: classbookBreadcrumbs,
  canAccess: (can, role) => classbookViews(can, role, "own").length > 0,
};
