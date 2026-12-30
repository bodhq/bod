import type { BreadcrumbItem, FrontendModule, ResourceDefinition } from "@bod/core";
import type { ExcuseScope } from "./hooks/useExcuseScope";

import { i18n as moduleI18n } from "@bod/core";

export function classbookViews(
  can: (permission: string) => boolean,
  activeRole?: string | null,
  scope: ExcuseScope = "none",
) {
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
  const scoped = activeRole === "teacher" && can("attendance.excuse") && scope !== "none";
  const manage = can("classbook.manage");
  return [
    ...(can("classbook.write") || can("classbook.manage") || can("attendance.mark")
      ? [{ id: "lessons" as const, title: moduleI18n.t("classbook:copy.lessonJournal") }]
      : []),
    ...(scoped || manage
      ? [{ id: "students" as const, title: moduleI18n.t("classbook:copy.studentAbsences") }]
      : []),
    ...(can("attendance.excuse") && (manage || scoped)
      ? [{ id: "decide" as const, title: moduleI18n.t("classbook:copy.excuseRequests") }]
      : []),
    ...(manage || (scoped && scope === "own")
      ? [{ id: "check" as const, title: moduleI18n.t("classbook:completeness.title") }]
      : []),
    ...(manage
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
  scope: ExcuseScope = "none",
): BreadcrumbItem[] {
  const requested = params.get("view");
  const views = classbookViews(can, activeRole, scope);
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
      : evidence === "snapshots" && can("school.manage")
        ? moduleI18n.t("classbook:snapshots.title")
        : resource?.title;
  if (title)
    result.push({
      title,
      href: `${pathname}?view=manage&evidence=${encodeURIComponent(evidence)}`,
    });
  return result;
}

// Stejný rozsah platí pro nabídku příkazů, drobečkovou navigaci a samotnou stránku.
export function withClassbookScope(
  module: FrontendModule,
  scope: ExcuseScope = "none",
): FrontendModule {
  return {
    ...module,
    navigation: {
      ...module.navigation,
      sections: (can, role) =>
        classbookViews(can, role, scope).map(({ id, title }) => ({ title, query: { view: id } })),
    },
    breadcrumbs: (path, params, resources, can, role) =>
      classbookBreadcrumbs(path, params, resources, can, role, scope),
  };
}
