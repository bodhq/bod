import type { Row } from "@bod/core";

import {
  usePathname,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import {
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  GitCompareArrows,
  History,
  Settings2,
  WandSparkles,
} from "lucide-react";

import {
  phases,
  plannerPhase,
  preparationGroup,
  reviewWorkspace,
  steps,
} from "../planner-navigation";

export function usePlannerNavigation(step: string, activePlanId?: string, version?: Row) {
  const { t } = useTranslation("timetable");
  const params = useSearchParams();
  const pathname = usePathname();
  const [workspace] = useQueryValue("workspace", "manual");
  const phaseIndex = plannerPhase(step, workspace);
  const phase = phases[phaseIndex] ?? phases[0];
  const can = usePermissions();
  const { resources } = useRecordCatalog();
  const groups = resources.find((resource) => resource.id === "teaching_groups");
  const canManageGroups = groups && can(groups.permission);
  const report = reviewWorkspace(step, workspace);
  const stepHref = (value: string) => {
    const query = new URLSearchParams(params);
    query.set("step", value);
    if (value !== "versions") {
      query.delete("workspace");
      query.delete("canvasFocus");
    }
    query.delete("record");
    query.delete("groupClass");
    if (phase.id === "prepare") {
      const group = preparationGroup(step, params);
      if (group) query.set("planningGroup", group);
      else query.delete("planningGroup");
      if (value === "teaching" && group) query.set("loadGroup", group);
      else query.delete("loadGroup");
    } else query.delete("loadGroup");
    query.delete("section");
    if (value !== "teaching") query.delete("loadAssignment");
    if (activePlanId) query.set("plan", activePlanId);
    if (version?.id) query.set("version", String(version.id));
    query.delete("tab");
    return `${pathname}?${query}`;
  };
  const assemblyHref = (id: string) => {
    const [path, search] = stepHref("versions").split("?");
    const query = new URLSearchParams(search);
    query.set("workspace", id);
    query.delete("canvasFocus");
    return `${path}?${query}`;
  };
  const editorTab = (id: string, title: string, icon: typeof CalendarDays) => ({
    id: `timetable-assembly-${id}`,
    title,
    icon,
    href: assemblyHref(id),
    isActive: () =>
      step === "versions" &&
      (id === "manual"
        ? !report && !["generate", "history"].includes(workspace)
        : workspace === id),
  });
  const navigation =
    phase.id === "prepare"
      ? phase.ids.flatMap((id) => {
          const item = steps.find((entry) => entry.id === id);
          if (!item || id === "plans" || (id === "groups" && !canManageGroups)) return [];
          return [
            {
              title: t(item.categoryKey),
              icon: item.icon,
              href: stepHref(id),
              isActive: () => id === step,
            },
          ];
        })
      : phase.id === "versions"
        ? [
            {
              id: "timetable-assembly-preferences",
              title: t("planner.category.preferences"),
              icon: Settings2,
              href: stepHref("preferences"),
              isActive: () => step === "preferences",
            },
            editorTab("manual", t("assembly.manual"), CalendarDays),
            editorTab("generate", t("generator.open"), WandSparkles),
            editorTab("history", t("commands.history"), History),
          ]
        : [
            editorTab("analysis", t("analysis.open"), ChartNoAxesCombined),
            editorTab("compare", t("compare.open"), GitCompareArrows),
            {
              id: "timetable-review",
              title: t(
                version?.status === "draft" ? "planner.beforePublish" : "planner.category.review",
              ),
              icon: Check,
              href: stepHref("review"),
              isActive: () => step === "review",
            },
          ];
  return { phaseIndex, navigation };
}
