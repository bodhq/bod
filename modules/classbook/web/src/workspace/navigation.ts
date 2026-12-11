import type { BreadcrumbItem, ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
export function classbookViews(can: (permission: string) => boolean, activeRole?: string | null) {
  const personal = ["student", "parent"].includes(activeRole ?? "");
  if (personal) {
    return [
      ...(can("classbook.read")
        ? [{ id: "overview", title: moduleI18n.t("classbook:copy.attendanceOverview") }]
        : []),
      ...(can("attendance.request")
        ? [{ id: "excuses", title: moduleI18n.t("classbook:copy.excuseRequests") }]
        : []),
    ];
  }
  return [
    ...(can("classbook.write") || can("classbook.manage") || can("attendance.mark")
      ? [{ id: "lessons", title: moduleI18n.t("classbook:copy.lessonJournal") }]
      : []),
    ...(can("attendance.excuse")
      ? [
          { id: "students", title: moduleI18n.t("classbook:copy.studentAbsences") },
          { id: "decide", title: moduleI18n.t("classbook:copy.processExcuseRequest") },
        ]
      : []),
    ...(can("classbook.manage")
      ? [
          { id: "check", title: moduleI18n.t("classbook:completeness.title") },
          { id: "manage", title: moduleI18n.t("classbook:navigation.records") },
        ]
      : []),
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
    const view =
      views.find(
        (item) =>
          item.id === (params.get("view") === "attendance" ? "excuses" : params.get("view")),
      ) ?? views[0];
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
          ? moduleI18n.t("classbook:copy.overview")
          : resource.id === "room_distance_models"
            ? moduleI18n.t("classbook:copy.transfers")
            : resource.id === "parent_students"
              ? moduleI18n.t("classbook:copy.studentsAndParents")
              : resource.title,
      href: `${pathname}?${module === "classbook" ? "view=manage&" : ""}evidence=${resource.id}`,
    });
  return result;
}
