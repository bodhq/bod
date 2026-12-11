import { i18n, type ModuleDefinition } from "@bod/core";
import { NotebookPen } from "lucide-react";

import "./i18n";
import { LoadingView } from "./views/LoadingView";

export const definition: ModuleDefinition = {
  id: "assignments",
  loading: LoadingView,
  navigation: {
    get title() {
      return i18n.t("assignments:pageTitle");
    },
    href: "/app/assignments",
    icon: NotebookPen,
  },
  resources: [],
  workflows: [],
  canAccess: (can) =>
    ["assignments.read", "assignments.write", "assignments.submit", "assignments.manage"].some(can),
};
