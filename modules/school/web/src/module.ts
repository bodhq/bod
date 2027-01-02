import type { ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { GraduationCap } from "lucide-react";

import "./i18n";
import { resources, workflows } from "./workspace/resources";
import { schoolRole } from "./workspace/roles";
import {
  canAccessSection,
  peopleSections,
  personnelPermissions,
  schoolAdministrationSections,
  schoolResourceLabels,
  schoolSections,
} from "./workspace/school-navigation";
import { SchoolLoadingView } from "./workspace/views/SchoolLoadingView";

export const definition: ModuleDefinition = {
  id: "school",
  permissionNotes: {
    "registry.manage": { message: { namespace: "school", key: "review.manageAccess" } },
  },
  loading: SchoolLoadingView,
  audience: schoolRole,
  roleLabels: {
    teacher: { namespace: "school", key: "people.teacher" },
    student: { namespace: "school", key: "copy.student" },
    parent: { namespace: "school", key: "copy.parent" },
  },
  navigation: {
    sections: (can, role) => {
      if ((role === "student" || role === "parent") && can("profile.self.read")) return [];
      const entries = schoolSections.flatMap((group) =>
        group.resources.flatMap((id) => {
          const resource = resources.find((item) => item.id === id);
          if (!resource || !can(resource.permission)) return [];
          return [
            {
              title: moduleI18n.t(`school:${schoolResourceLabels[id]}`),
              group: moduleI18n.t(`school:${group.titleKey}`),
              icon: resource.icon,
              query: { evidence: id },
            },
          ];
        }),
      );
      const areas = [
        { id: "people", title: moduleI18n.t("school:navigation.people"), items: peopleSections },
        {
          id: "administration",
          title: moduleI18n.t("school:admin.title"),
          items: schoolAdministrationSections,
        },
      ];
      return [
        ...entries,
        ...areas.flatMap((area) =>
          area.items
            .filter((item) => canAccessSection(can, item))
            .map((item) => ({
              group: area.title,
              title: moduleI18n.t(`school:${item.titleKey}`),
              icon: item.icon,
              query: { schoolArea: area.id, adminSection: item.id },
            })),
        ),
      ];
    },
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
    can("incidents.manage") ||
    can("people.manage") ||
    can("accounts.issue") ||
    personnelPermissions.some((permission) => can(permission)),
};
