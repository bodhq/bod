import type { ResourceDefinition } from "@/core/records/types";
import type { BreadcrumbItem } from "@/core/shell/navigation";
export function classbookViews(can: (permission: string) => boolean, activeRole?: string | null) {
  const personal = ["student", "parent"].includes(activeRole ?? "");
  if (personal) {
    return [
      ...(can("classbook.read") ? [{ id: "overview", title: "Přehled absence" }] : []),
      ...(can("classbook.read") && can("attendance.request")
        ? [{ id: "attendance", title: "Omlouvání absence" }]
        : []),
      ...(can("attendance.request") ? [{ id: "excuses", title: "Moje omluvenky" }] : []),
    ];
  }
  return [
    ...(can("classbook.write") || can("classbook.manage") || can("attendance.mark")
      ? [{ id: "lessons", title: "Deník výuky" }]
      : []),
    ...(can("attendance.excuse") ? [{ id: "decide", title: "Vyřízení omluvenky" }] : []),
    ...(can("classbook.manage") ? [{ id: "manage", title: "Docházka a omluvenky" }] : []),
  ];
}

export function classbookBreadcrumbs(
  pathname: string,
  params: URLSearchParams,
  resources: ResourceDefinition[],
  can: (permission: string) => boolean,
  activeRole?: string | null,
): BreadcrumbItem[] {
  const module = "classbook";
  const result: BreadcrumbItem[] = [];
  if (module === "classbook") {
    const views = classbookViews(can, activeRole);
    const view = views.find((item) => item.id === params.get("view")) ?? views[0];
    if (!view) return [];
    result.push({ title: view.title, href: `${pathname}?view=${view.id}` });
    if (view.id !== "manage") return result;
  }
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
      href: `${pathname}?${module === "classbook" ? "view=manage&" : ""}evidence=${resource.id}`,
    });
  return result;
}
