import { i18n, type ModuleDefinition } from "@bod/core";
import { NotebookPen } from "lucide-react";

import "./i18n";
import { assignmentAreas } from "./workspace/areas";
import { AssignmentsLoadingView } from "./workspace/views/AssignmentsLoadingView";

export const definition: ModuleDefinition = {
  id: "assignments",
  loading: AssignmentsLoadingView,
  navigation: {
    sections: (can, role) =>
      assignmentAreas(can, role === "student").items.map(({ id, title, icon }) => ({
        title,
        icon,
        query: { assignmentArea: id },
      })),
    get title() {
      return i18n.t("assignments:activity.workspaceTitle");
    },
    href: "/app/assignments",
    icon: NotebookPen,
  },
  resources: [],
  workflows: [],
  canAccess: (can) =>
    [
      "assignments.read",
      "assignments.write",
      "assignments.submit",
      "assignments.manage",
      "activities.read",
      "activities.respond",
      "activities.write",
      "activities.manage",
    ].some(can),
};
