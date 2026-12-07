import type { Row } from "@bod/core";

import {
  rowLabel,
  searchText,
  shortId,
  useRecordCatalog,
  useRecordScope,
  useReferenceNames,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useState } from "react";

import { usePlanningData } from "./usePlanningData";
import { useTeachingPlanData } from "./useTeachingPlanData";

export function useTeachingLoads({ planId }: { planId: string }) {
  const { t } = useTranslation("timetable");
  const data = useTeachingPlanData(planId);
  const scope = useRecordScope();
  const planning = usePlanningData();
  const names = useReferenceNames(["users"]);
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const [search, setSearch] = useState("");
  const [teacher, setTeacher] = useState("");
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const assignments = data.assignments.filter((row) => row.teaching_plan_id === planId);
  const weeks = data.weeks
    .filter((row) => row.teaching_plan_id === planId)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const label = (id: unknown, collection: string, fallback: string) => {
    const row = planning.rows(collection).find((item) => (item.id ?? item.code) === id);
    return row ? rowLabel(row) : `${fallback} ${shortId(id)}`;
  };
  const teacherName = (id: unknown) =>
    planning.rows("users").find((row) => row.id === id)
      ? rowLabel(planning.rows("users").find((row) => row.id === id) ?? {})
      : (names.users?.[String(id)] ?? `Vyučující ${shortId(id)}`);
  const rows = assignments
    .filter((row) => !teacher || row.teacher_id === teacher)
    .filter((row) =>
      searchText(
        `${label(row.subject_id, "subjects", "Předmět")} ${label(row.group_id, "teaching_groups", "Skupina")} ${teacherName(row.teacher_id)}`,
      ).includes(searchText(search)),
    );
  const missing = assignments.filter((row) =>
    weeks.some(
      (week) =>
        !data.loads.some(
          (load) => load.teaching_assignment_id === row.id && load.cycle_week_id === week.id,
        ),
    ),
  ).length;
  const resource = getResource("teaching_assignments");
  const teachers = planning
    .rows("users")
    .filter(
      (row) =>
        Array.isArray(row.roles) &&
        row.roles.includes("teacher") &&
        (row.is_active || row.id === editor?.row?.teacher_id),
    );
  const teacherOptions = Object.fromEntries(teachers.map((row) => [String(row.id), rowLabel(row)]));
  const fields = [
    "group_id",
    "subject_id",
    "teacher_id",
    "consecutive_periods",
    "required_room_type_code",
    "preferred_start_position",
  ].flatMap((name) => {
    const field = resource.fields.find((item) => item.name === name);
    if (!field) return [];
    if (name === "teacher_id")
      return [
        {
          ...field,
          reference: undefined,
          options: Object.keys(teacherOptions),
          optionLabels: teacherOptions,
        },
      ];
    return [
      name === "required_room_type_code"
        ? { ...field, label: "Typ učebny pro všechny hodiny" }
        : field,
    ];
  });
  const groupsAvailable = planning
    .rows("teaching_groups")
    .some((row) => !scope || row.school_year_id === scope.defaults.school_year_id);
  return {
    data: {
      ...data,
      loading: data.loading || planning.loading,
      error:
        data.error ?? (planning.errors.length ? new Error(t("setup.recordsError")) : undefined),
      retry: () => {
        void data.retry();
        planning.retry();
      },
    },
    groupsAvailable,
    getResource,
    refresh,
    search,
    setSearch,
    teacher,
    setTeacher,
    editor,
    setEditor,
    assignments,
    weeks,
    label,
    teacherName,
    rows,
    missing,
    fields,
  };
}
