import type { BreadcrumbItem, ModuleDefinition, ResourceDefinition } from "@bod/core";

import { matchesNavigationPath, i18n as moduleI18n, navigationTitle } from "@bod/core";

const teaching = ["timetable", "classbook", "grading", "assignments"];
const organization = ["calendar", "forms", "reservations", "school", "rooms"];
const moduleOrder = ["communication", ...teaching, ...organization];

export function moduleNavigation(
  modules: ModuleDefinition[],
  personal: boolean,
  labels: { teaching: string; organization: string },
) {
  return [...modules]
    .sort((a, b) => moduleOrder.indexOf(a.id) - moduleOrder.indexOf(b.id))
    .map(({ id, navigation }) => ({
      id,
      href: navigation.href,
      sections: navigation.sections,
      isActive: navigation.isActive,
      icon: navigation.icon,
      title: navigationTitle(navigation, personal),
      group:
        navigation.group ??
        (teaching.includes(id)
          ? labels.teaching
          : organization.includes(id)
            ? labels.organization
            : undefined),
    }));
}

export function workspaceBreadcrumbs(
  pathname: string,
  params: URLSearchParams,
  resources: ResourceDefinition[],
  can: (permission: string) => boolean,
  role: string | null | undefined,
  modules: ModuleDefinition[],
): BreadcrumbItem[] {
  const module = modules.find((item) => matchesNavigationPath(pathname, item.navigation.href));
  if (!module?.canAccess(can, role)) return [];
  if (module.breadcrumbs) return module.breadcrumbs(pathname, params, resources, can, role);
  const resource = resources.find(
    (item) =>
      item.module === module.id && item.id === params.get("evidence") && can(item.permission),
  );
  return resource
    ? [
        {
          title:
            resource.id === "parent_students"
              ? moduleI18n.t("application:copy.studentsAndParents")
              : resource.title,
          href: `${pathname}?evidence=${resource.id}`,
        },
      ]
    : [];
}
