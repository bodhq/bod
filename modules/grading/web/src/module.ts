import { i18n, type ModuleDefinition } from "@bod/core";
import { GraduationCap } from "lucide-react";

import "./i18n";
import { LoadingView } from "./views/LoadingView";

export const definition: ModuleDefinition = {
  id: "grading",
  loading: LoadingView,
  navigation: {
    get title() {
      return i18n.t("grading:pageTitle");
    },
    href: "/app/grading",
    icon: GraduationCap,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["grading.read", "grading.write", "grading.manage"].some(can),
};
