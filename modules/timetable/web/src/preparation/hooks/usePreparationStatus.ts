import type { Row } from "@bod/core";

import {
  recordQueries,
  usePermissions,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
} from "@bod/core";
import { useQueries } from "@tanstack/react-query";

import { usePlanningData } from "../../workspace/hooks/usePlanningData";

export function usePreparationStatus(planId: string, plansLoading: boolean) {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const { t } = useTranslation("timetable");
  const scope = useRecordScope();
  const planning = usePlanningData({ collections: ["teaching_groups"], includeDirectory: false });
  const ids = [
    "teaching_cycle_weeks",
    "teaching_cycle_steps",
    "teaching_assignments",
    "teaching_assignment_weeks",
    "time_grids",
    "time_slots",
  ];
  const queries = useQueries({
    queries: ids.map((id) => {
      const resource = getResource(id);
      return {
        ...recordQueries.all(
          resource,
          ["teaching_cycle_weeks", "teaching_assignments"].includes(id)
            ? { teaching_plan_id: planId }
            : {},
        ),
        enabled: !!planId && can(resource.permission),
      };
    }),
  });
  const rows = (id: string): Row[] => queries[ids.indexOf(id)]?.data ?? [];
  const known = (collections: string[]) =>
    !!planId && collections.every((id) => queries[ids.indexOf(id)]?.isSuccess);
  const weeks = rows("teaching_cycle_weeks").filter((row) => row.teaching_plan_id === planId);
  const assignments = rows("teaching_assignments").filter((row) => row.teaching_plan_id === planId);
  const groups = planning
    .rows("teaching_groups")
    .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id);
  const gridsWithSlots = new Set(rows("time_slots").map((slot) => slot.time_grid_id));
  const configuredGrids = rows("time_grids").filter((grid) => gridsWithSlots.has(grid.id));
  const loads = new Set(
    rows("teaching_assignment_weeks").map((load) =>
      JSON.stringify([load.teaching_assignment_id, load.cycle_week_id]),
    ),
  );
  const complete = weeks.length
    ? assignments.filter((assignment) =>
        weeks.every((week) => loads.has(JSON.stringify([assignment.id, week.id]))),
      ).length
    : 0;
  const ready: Record<string, boolean | undefined> = {
    plans: !!planId,
    cycle: known(["teaching_cycle_weeks", "teaching_cycle_steps"])
      ? !!weeks.length &&
        rows("teaching_cycle_steps").some((row) => row.teaching_plan_id === planId)
      : undefined,
    groups: planning.available("teaching_groups") ? groups.length > 0 : undefined,
    teaching: known(["teaching_assignments", "teaching_assignment_weeks", "teaching_cycle_weeks"])
      ? assignments.length > 0 && complete === assignments.length
      : undefined,
    setup: known(["time_grids", "time_slots"]) ? configuredGrids.length > 0 : undefined,
  };
  const details = {
    cycle: t("planner.weekCount", { total: weeks.length }),
    setup: t("planner.bellCount", { total: configuredGrids.length }),
    groups: t("planner.groupCount", { total: groups.length }),
    teaching: t("planner.loadCount", { complete, total: assignments.length }),
  };
  return {
    ready,
    details,
    canOpenGroups: can(getResource("teaching_groups").permission),
    loading: plansLoading || planning.loading || queries.some((query) => query.isLoading),
    error:
      queries.find((query) => query.isError)?.error ??
      (planning.errors.length ? new Error(t("setup.recordsError")) : undefined),
    retry: () =>
      Promise.all([
        ...queries
          .filter((_query, index) => !!planId && can(getResource(ids[index] ?? "").permission))
          .map((query) => query.refetch()),
        planning.retry(),
      ]),
  };
}
