import { i18n, type ModuleDefinition } from "@bod/core";
import { GraduationCap } from "lucide-react";

import "./i18n";
import { gradingAreas } from "./workspace/areas";
import { GradingLoadingView } from "./workspace/views/GradingLoadingView";

export const definition: ModuleDefinition = {
  id: "grading",
  permissionNotes: {
    "grading.manage": {
      message: { namespace: "grading", key: "manageGradesOnly" },
      unless: "grading.write",
    },
  },
  loading: GradingLoadingView,
  navigation: {
    sections: (can) =>
      gradingAreas(can).items.map(({ id, title, icon }) => ({ title, icon, query: { area: id } })),
    get title() {
      return i18n.t("grading:pageTitle");
    },
    href: "/app/grading",
    icon: GraduationCap,
  },
  resources: [],
  workflows: [],
  canAccess: (can) =>
    [
      "grading.read",
      "grading.write",
      "grading.manage",
      "grading.classification.decide",
      "grading.classification.close",
      "grading.classification.correct",
      "grading.policy.approve",
      "grading.policy.override",
    ].some(can),
};
