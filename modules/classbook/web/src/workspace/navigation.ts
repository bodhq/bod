import type { BreadcrumbItem, ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";

export function classbookViews(can: (permission: string) => boolean, activeRole?: string | null) {
  const personal = ["student", "parent"].includes(activeRole ?? "");
  if (personal) {
    return [
      ...(can("classbook.read")
        ? [{ id: "overview" as const, title: moduleI18n.t("classbook:copy.attendanceOverview") }]
        : []),
      ...(can("attendance.request")
        ? [{ id: "excuses" as const, title: moduleI18n.t("classbook:copy.excuseRequests") }]
        : []),
    ];
  }
  return [
    ...(can("classbook.write") || can("classbook.manage") || can("attendance.mark")
      ? [{ id: "lessons" as const, title: moduleI18n.t("classbook:copy.lessonJournal") }]
      : []),
    ...(can("attendance.excuse") || can("classbook.manage")
      ? [{ id: "students" as const, title: moduleI18n.t("classbook:copy.studentAbsences") }]
      : []),
    ...(can("attendance.excuse")
      ? [{ id: "decide" as const, title: moduleI18n.t("classbook:copy.processExcuseRequest") }]
      : []),
    ...(can("classbook.manage") || (activeRole === "teacher" && can("attendance.excuse"))
      ? [{ id: "check" as const, title: moduleI18n.t("classbook:completeness.title") }]
      : []),
    ...(can("classbook.manage")
      ? [{ id: "manage" as const, title: moduleI18n.t("classbook:administration.title") }]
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
  const requested = params.get("view");
  const views = classbookViews(can, activeRole);
  const view =
    views.find((item) => item.id === (requested === "attendance" ? "excuses" : requested)) ??
    views[0];
  if (!view) return [];
  const result: BreadcrumbItem[] = [{ title: view.title, href: `${pathname}?view=${view.id}` }];
  if (view.id !== "manage") return result;
  const evidence = params.get("evidence") || "attendance_records";
  const resource = resources.find(
    (item) => item.module === "classbook" && item.id === evidence && can(item.permission),
  );
  const title =
    evidence === "delegations"
      ? moduleI18n.t("classbook:delegations.title")
      : evidence === "snapshots"
        ? moduleI18n.t("classbook:snapshots.title")
        : resource?.title;
  if (title)
    result.push({
      title,
      href: `${pathname}?view=manage&evidence=${encodeURIComponent(evidence)}`,
    });
  return result;
}
