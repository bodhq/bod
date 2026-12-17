import type { BreadcrumbItem, ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";

import {
  availableTimetableItem,
  dailySection,
  dailySections,
  personalRequests,
  timetableMode,
  timetableViews,
} from "./navigation";
import { defaultPlannerStep, phases, plannerPhase, sections, steps } from "./planner-navigation";

export function timetableBreadcrumbs(
  pathname: string,
  params: URLSearchParams,
  resources: ResourceDefinition[],
  can: (permission: string) => boolean,
  activeRole?: string | null,
): BreadcrumbItem[] {
  const result: BreadcrumbItem[] = [];
  {
    const ownRequests = activeRole === "teacher" && can("timetable.read");
    const mode = timetableMode(params.get("view") ?? "", can, params, ownRequests);
    const item = timetableViews.find((row) => row.id === mode);
    if (!item || !availableTimetableItem(item, can, ownRequests)) return [];
    result.push({
      title: moduleI18n.t(
        `timetable:${mode === "changes" && personalRequests(can, ownRequests) ? "requests.title" : item.titleKey}`,
      ),
      href: `${pathname}?view=${mode}`,
    });
    if (mode === "changes") {
      const section = dailySections.find(
        (row) => row.id === dailySection(params.get("changesTab") ?? "", can, ownRequests),
      );
      if (section)
        result.push({
          title: moduleI18n.t(`timetable:${section.titleKey}`),
          href: `${pathname}?view=changes&changesTab=${section.id}`,
        });
      return result;
    }
    if (mode === "schedule") return result;
    const requested =
      params.get("step") ??
      Object.entries(sections).find(([, section]) =>
        section.ids.includes(params.get("evidence") ?? ""),
      )?.[0];
    const step =
      steps.find((item) => item.id === requested) ??
      steps.find((item) => item.id === defaultPlannerStep);
    const phase = step ? phases[plannerPhase(step.id)] : undefined;
    if (phase && phase.id !== step?.id)
      result.push({ title: phase.title, href: `${pathname}?view=manage&step=${phase.id}` });
    if (step)
      result.push({
        title: step.title.replace(/^\d+\.\s*/, ""),
        href: `${pathname}?view=manage&step=${step.id}`,
      });
    if (
      !step ||
      ["cycle", "calendar"].includes(step.id) ||
      (sections[step.id]?.ids.length ?? 0) < 2
    )
      return result;
    const ids = sections[step.id]?.ids ?? [];
    const id = ids.includes(params.get("tab") ?? "") ? params.get("tab") : ids[0];
    const resource = resources.find((item) => item.id === id && can(item.permission));
    if (resource) result.push({ title: resource.title });
    return result;
  }
}
