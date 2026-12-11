import type { BreadcrumbItem, ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
export function roomBreadcrumbs(
  pathname: string,
  params: URLSearchParams,
  resources: ResourceDefinition[],
  can: (permission: string) => boolean,
): BreadcrumbItem[] {
  const module = "rooms";
  const result: BreadcrumbItem[] = [];
  const resource = resources.find(
    (item) => item.module === module && item.id === params.get("evidence") && can(item.permission),
  );
  if (resource)
    result.push({
      title:
        resource.id === "rooms"
          ? moduleI18n.t("rooms:copy.overview")
          : resource.id === "room_distance_models"
            ? moduleI18n.t("rooms:copy.transfers")
            : resource.id === "parent_students"
              ? moduleI18n.t("rooms:copy.studentsAndParents")
              : resource.title,
      href: `${pathname}?evidence=${resource.id}`,
    });
  if (module === "rooms" && resource?.id === "rooms" && params.get("record")) {
    result.push({
      title: moduleI18n.t("rooms:copy.roomDetails"),
      href: `${pathname}?evidence=rooms&record=${encodeURIComponent(params.get("record") ?? "")}`,
    });
    result.push({
      title:
        params.get("section") === "groups"
          ? moduleI18n.t("rooms:copy.homeGroups")
          : moduleI18n.t("rooms:copy.availability"),
    });
  }
  return result;
}
