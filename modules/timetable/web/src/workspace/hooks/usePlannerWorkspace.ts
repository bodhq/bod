import type { Row } from "@bod/core";

import {
  monday,
  recordQueries,
  request,
  useConfirm,
  usePathname,
  useQueryValue,
  useRecordCatalog,
  useRecordScope,
  useSearchParams,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { defaultPlannerStep, sections } from "../planner-navigation";

export function usePlannerWorkspace({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const scope = useRecordScope();
  const params = useSearchParams();
  const pathname = usePathname();
  const [requestedStep, setStep] = useQueryValue(
    "step",
    Object.entries(sections).find(([, section]) =>
      section.ids.includes(params.get("evidence") ?? ""),
    )?.[0] ?? "",
  );
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const [cycleDirty, setCycleDirty] = useState(false);
  useEffect(() => {
    onDirtyChange?.(cycleDirty);
    return () => onDirtyChange?.(false);
  }, [cycleDirty, onDirtyChange]);
  const navigate = (action: () => void) => {
    if (!cycleDirty) {
      action();
      return;
    }
    confirm({
      title: t("view.discardTitle"),
      description: t("view.discardDescription"),
      confirmLabel: t("view.discard"),
      destructive: true,
      onConfirm: action,
    });
  };
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [creatingVersion, setCreatingVersion] = useState(false);
  const [planId, setPlanId] = useQueryValue("plan");
  const [versionId, setVersionId] = useQueryValue("version");
  const [tab, setTab] = useQueryValue("tab");
  const plans = useQuery(recordQueries.all(getResource("teaching_plans")));
  const availablePlans = (plans.data ?? []).filter(
    (row) =>
      !scope?.defaults.school_year_id || row.school_year_id === scope.defaults.school_year_id,
  );
  const basePlanName = t("planner.defaultPlanName", { year: scope?.interval.label ?? "" });
  const planNames = new Set(availablePlans.map((row) => String(row.name)));
  let defaultPlanName: string = basePlanName;
  for (let number = 2; planNames.has(defaultPlanName); number++)
    defaultPlanName = t("planner.numberedPlanName", { name: basePlanName, number });
  const step = Object.hasOwn(sections, requestedStep) ? requestedStep : defaultPlannerStep;
  const versions = useQuery({
    ...recordQueries.all(getResource("timetable_versions")),
    enabled: ["versions", "preferences", "review"].includes(step),
  });
  const plan = availablePlans.find((row) => row.id === planId) ?? availablePlans[0];
  const activePlanId = String(plan?.id ?? "");
  const availableVersions = (versions.data ?? []).filter(
    (row) => row.teaching_plan_id === activePlanId,
  );
  const version =
    availableVersions.find((row) => row.id === versionId) ??
    availableVersions.find((row) => row.status === "draft") ??
    availableVersions[0];
  const needsPlan = [
    "prepare",
    "blocks",
    "cycle",
    "teaching",
    "versions",
    "preferences",
    "calendar",
    "review",
  ].includes(step);
  const section = sections[step] ?? { ids: [] };
  const resourceId = (section.ids.includes(tab) ? tab : section.ids[0]) ?? "";
  const resource = resourceId ? getResource(resourceId) : null;
  const bound =
    needsPlan && plan
      ? ["timetable_entries", "timetable_preferences"].includes(resourceId)
        ? { timetable_version_id: version?.id }
        : { teaching_plan_id: activePlanId }
      : {};
  return {
    getResource,
    hasSchoolYear: !!scope?.defaults.school_year_id,
    assemblyGroup:
      step === "groups"
        ? params.get("planningGroup")
        : step === "teaching"
          ? params.get("loadGroup")
          : null,
    stepHref: (value: string, nextTab = "") => {
      const query = new URLSearchParams(params);
      query.set("step", value);
      query.delete("record");
      query.delete("groupClass");
      const selectedGroup = params.get("planningGroup");
      if (value === "teaching" && step === "groups" && selectedGroup)
        query.set("loadGroup", selectedGroup);
      else if (value !== "teaching") query.delete("loadGroup");
      query.delete("section");
      if (value !== "teaching") query.delete("loadAssignment");
      if (activePlanId) query.set("plan", activePlanId);
      if (version?.id) query.set("version", String(version.id));
      if (nextTab) query.set("tab", nextTab);
      else query.delete("tab");
      return `${pathname}?${query}`;
    },
    step,
    setStep,
    setCycleDirty,
    cycleDirty,
    navigate,
    creatingPlan,
    setCreatingPlan,
    planFields: getResource("teaching_plans")
      .fields.filter((field) => field.name === "name")
      .map((field) => ({
        ...field,
        label: t("planner.planName"),
      })),
    planInitial: {
      name: defaultPlanName,
    },
    createPlan: async (body: Row) => {
      if (!scope?.defaults.school_year_id) throw new Error(t("planner.needYear"));
      const resource = getResource("teaching_plans");
      const created = await request<Row>("POST", resource.path, {
        body: resource.parseCreate({
          ...body,
          cycle_anchor_monday: scope ? monday(scope.interval.start) : "",
          school_year_id: scope?.defaults.school_year_id,
        }),
      });
      await refresh();
      setPlanId(String(created.id), { step: "cycle", version: "", tab: "" });
      setCreatingPlan(false);
    },
    createVersion: async (body: Row) => {
      const resource = getResource("timetable_versions");
      const created = await request<Row>("POST", resource.path, {
        body: resource.parseCreate({ ...body, teaching_plan_id: activePlanId }),
      });
      await refresh();
      setStep("versions", {
        plan: activePlanId,
        version: String(created.id),
        tab: "timetable_entries",
      });
      setCreatingVersion(false);
    },
    creatingVersion,
    setCreatingVersion,
    setPlanId,
    setVersionId,
    setTab,
    plans,
    versions,
    availablePlans,
    plan,
    activePlanId,
    availableVersions,
    version,
    needsPlan,
    section,
    resourceId,
    resource,
    bound,
  };
}
