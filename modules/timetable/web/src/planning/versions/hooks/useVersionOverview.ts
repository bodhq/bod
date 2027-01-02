import {
  i18n as moduleI18n,
  recordQueries,
  useTranslation as useModuleTranslation,
  useRecordCatalog,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { versionQueries } from "../queries";

export function useVersionOverview(versionId: string, planId?: string) {
  useModuleTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const query = useQuery(versionQueries.overview(versionId));
  const wrongPlan = planId !== undefined && query.data && query.data.plan.id !== planId;
  const overview = wrongPlan ? undefined : query.data;
  const metadata = useQuery({
    ...recordQueries.all(getResource("teaching_assignments"), {
      teaching_plan_id: overview?.plan.id ?? "",
    }),
    enabled: !!overview?.plan.id,
  });
  const byId = new Map((metadata.data ?? []).map((assignment) => [assignment.id, assignment]));
  const incomplete =
    metadata.isSuccess &&
    overview?.assignments.some((assignment) => {
      const length = byId.get(assignment.teaching_assignment_id)?.consecutive_periods;
      return typeof length !== "number" || !Number.isInteger(length) || length < 1;
    });
  const assignments = (overview?.assignments ?? []).map((assignment) => ({
    ...assignment,
    id: assignment.teaching_assignment_id,
    teaching_plan_id: overview?.plan.id,
    consecutive_periods: Number(byId.get(assignment.teaching_assignment_id)?.consecutive_periods),
  }));
  const names: Record<string, Record<string, string>> = {
    subjects: Object.fromEntries(assignments.map((row) => [row.subject_id, row.subject_name])),
    teaching_groups: Object.fromEntries(assignments.map((row) => [row.group_id, row.group_name])),
    users: Object.fromEntries(assignments.map((row) => [row.teacher_id, row.teacher_name])),
    rooms: Object.fromEntries(
      (overview?.entries ?? []).flatMap((row) =>
        row.room_id
          ? [[row.room_id, row.room_code ?? row.room_name ?? moduleI18n.t("timetable:copy.room")]]
          : [],
      ),
    ),
  };
  return {
    overview,
    names,
    // nazvy doplnuji cteci model, nepatri do optimistickeho stavu zapisu
    entries: (overview?.entries ?? []).map(
      ({ room_code: _code, room_name: _name, ...entry }) => entry,
    ),
    assignments,
    weeks: overview?.cycle_weeks ?? [],
    slots: overview?.time_slots ?? [],
    workloads: overview?.workloads ?? [],
    loading: query.isPending || (!!overview && metadata.isPending),
    error:
      query.error ??
      metadata.error ??
      (wrongPlan || incomplete ? new Error(moduleI18n.t("timetable:commands.changed")) : null),
    retry: () => Promise.all([query.refetch(), ...(overview?.plan.id ? [metadata.refetch()] : [])]),
  };
}
