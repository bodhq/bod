import type { ResourceDefinition } from "@/core/records/types";
import type { BreadcrumbItem } from "@/core/shell/navigation";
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
          ? "Přehled"
          : resource.id === "room_distance_models"
            ? "Přesuny"
            : resource.id === "parent_students"
              ? "Žáci a rodiče"
              : resource.title,
      href: `${pathname}?evidence=${resource.id}`,
    });
  if (module === "rooms" && resource?.id === "rooms" && params.get("record")) {
    result.push({
      title: "Detail učebny",
      href: `${pathname}?evidence=rooms&record=${encodeURIComponent(params.get("record") ?? "")}`,
    });
    result.push({
      title: params.get("section") === "groups" ? "Kmenové skupiny" : "Dostupnost v čase",
    });
  }
  return result;
}
