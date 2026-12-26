import type { ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { GraduationCap } from "lucide-react";

import "./i18n";
import { resources, workflows } from "./workspace/resources";
import { schoolRole } from "./workspace/roles";
import { SchoolLoadingView } from "./workspace/views/SchoolLoadingView";

export const definition: ModuleDefinition = {
  id: "school",
  permissionNotes: {
    "registry.manage": { message: { namespace: "school", key: "review.manageAccess" } },
    "registry.report.export": { message: { namespace: "school", key: "review.exportAccess" } },
    "registry.profile.approve": { message: { namespace: "school", key: "review.expertAccess" } },
  },
  loading: SchoolLoadingView,
  audience: schoolRole,
  roleLabels: {
    teacher: { namespace: "school", key: "people.teacher" },
    student: { namespace: "school", key: "copy.student" },
    parent: { namespace: "school", key: "copy.parent" },
  },
  navigation: {
    get title() {
      return moduleI18n.t("school:copy.school");
    },
    titleKey: { namespace: "school", key: "navigation.title" },
    href: "/app/school",
    icon: GraduationCap,
  },
  resources,
  workflows,
  canAccess: (can, role) =>
    ((role === "parent" || role === "student") && can("profile.self.read")) ||
    can("school.identity.verify") ||
    can("school.manage") ||
    can("registry.manage") ||
    can("registry.report.read") ||
    can("registry.profile.approve") ||
    can("incidents.manage") ||
    can("people.manage") ||
    can("accounts.issue"),
};
