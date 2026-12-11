import type { BreadcrumbItem, ModuleDefinition, ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";

export function workspaceBreadcrumbs(
  pathname: string,
  params: URLSearchParams,
  resources: ResourceDefinition[],
  can: (permission: string) => boolean,
  role: string | null | undefined,
  modules: ModuleDefinition[],
): BreadcrumbItem[] {
  const module = modules.find(
    (item) => pathname === item.navigation.href || pathname.startsWith(`${item.navigation.href}/`),
  );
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
