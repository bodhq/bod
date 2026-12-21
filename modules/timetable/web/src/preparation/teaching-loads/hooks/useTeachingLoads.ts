import type { FieldDefinition, Row } from "@bod/core";

import {
  request,
  resourcePath,
  rowLabel,
  searchText,
  shortId,
  useExtension,
  useQueryValue,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { groupClassNames, groupScopeIds } from "@bod/school";
import { useState } from "react";

import { useVersionOverview } from "../../../planning/versions/hooks/useVersionOverview";
import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { useTeachingPlanData } from "./useTeachingPlanData";

export function useTeachingLoads({ planId }: { planId: string }) {
  const { t, i18n } = useTranslation("timetable");
  const data = useTeachingPlanData(planId);
  const scope = useRecordScope();
  const planning = usePlanningData();
  const [versionId] = useQueryValue("version");
  const overview = useVersionOverview(versionId);
  const teacherNames = overview.overview?.plan.id === planId ? overview.names.users : {};
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const [focused, setFocused] = useQueryValue("loadAssignment");
  const [search, setSearch] = useState("");
  const [teacher, setTeacher] = useState("");
  const [group, setGroup] = useState("");
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const assignments = data.assignments.filter((row) => row.teaching_plan_id === planId);
  const weeks = data.weeks
    .filter((row) => row.teaching_plan_id === planId)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const label = (id: unknown, collection: string, fallback: string) => {
    const row = planning.rows(collection).find((item) => (item.id ?? item.code) === id);
    if (row && collection === "teaching_groups") return groupLabel(row);
    return row ? rowLabel(row) : `${fallback} ${shortId(id)}`;
  };
  const teacherName = (id: unknown) =>
    planning.rows("users").find((row) => row.id === id)
      ? rowLabel(planning.rows("users").find((row) => row.id === id) ?? {})
      : (teacherNames?.[String(id)] ?? `${t("loads.teacher")} ${shortId(id)}`);
  const incomplete = (row: Row) =>
    !weeks.length ||
    weeks.some(
      (week) =>
        !data.loads.some(
          (load) => load.teaching_assignment_id === row.id && load.cycle_week_id === week.id,
        ),
    );
  const compare = (a: string, b: string) =>
    a.localeCompare(b, i18n.resolvedLanguage, { numeric: true });
  const groupContext = {
    groups: planning
      .rows("teaching_groups")
      .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id),
    memberships: planning.rows("teaching_group_memberships"),
    enrollments: planning.rows("class_enrollments"),
    from: scope?.interval.start ?? "0000-01-01",
    to: scope?.interval.end ?? "9999-12-31",
    membershipAvailable: planning.membershipAvailable,
  };
  const classesFor = groupClassNames(
    groupContext,
    planning
      .rows("classes")
      .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id),
  );
  function groupLabel(row: Row) {
    const name = rowLabel(row);
    const classes = classesFor(row.id);
    const year = scope?.interval.label;
    if (!year) return name;
    return classes && classes !== name
      ? t("loads.context", { name, classes, year })
      : t("loads.yearGroup", { name, year });
  }
  const scopeGroups = groupScopeIds(group, groupContext);
  const assignedGroupIds = new Set(assignments.map((row) => String(row.group_id)));
  const groupOptions = groupContext.groups
    .filter((row) =>
      [...groupScopeIds(String(row.id), groupContext)].some((id) => assignedGroupIds.has(id)),
    )
    .map((row) => ({ id: String(row.id), label: groupLabel(row) }))
    .sort((a, b) => compare(a.label, b.label));
  const rows = assignments
    .filter((row) => !focused || row.id === focused)
    .filter((row) => !incompleteOnly || incomplete(row))
    .filter((row) => !teacher || row.teacher_id === teacher)
    .filter((row) => !group || scopeGroups.has(String(row.group_id)))
    .filter((row) =>
      searchText(
        `${label(row.subject_id, "subjects", t("loads.subject"))} ${label(row.group_id, "teaching_groups", t("loads.group"))} ${teacherName(row.teacher_id)}`,
      ).includes(searchText(search)),
    )
    .sort(
      (a, b) =>
        compare(
          label(a.group_id, "teaching_groups", ""),
          label(b.group_id, "teaching_groups", ""),
        ) ||
        compare(label(a.subject_id, "subjects", ""), label(b.subject_id, "subjects", "")) ||
        compare(teacherName(a.teacher_id), teacherName(b.teacher_id)),
    );

  const missing = assignments.filter(incomplete).length;
  const resource = getResource("teaching_assignments");
  const teachers = planning
    .rows("users")
    .filter(
      (row) =>
        (row.is_teacher === true || (Array.isArray(row.roles) && row.roles.includes("teacher"))) &&
        (row.is_active || row.id === editor?.row?.teacher_id),
    );
  const teacherOptions = Object.fromEntries(teachers.map((row) => [String(row.id), rowLabel(row)]));
  if (editor?.row?.teacher_id && !teacherOptions[String(editor.row.teacher_id)])
    teacherOptions[String(editor.row.teacher_id)] = teacherName(editor.row.teacher_id);
  const fieldLabels: Record<string, string> = {
    group_id: t("loads.group"),
    subject_id: t("loads.subject"),
    teacher_id: t("loads.teacher"),
    consecutive_periods: t("loads.consecutive"),
    required_room_type_code: t("loads.roomType"),
    preferred_start_position: t("loads.preferredStart"),
  };
  const equipmentControl = useExtension<NonNullable<FieldDefinition["control"]>>(
    "rooms.equipment-requirements",
  );
  const fields: FieldDefinition[] = [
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
          label: fieldLabels[name] ?? field.label,
          reference: undefined,
          options: Object.keys(teacherOptions),
          optionLabels: teacherOptions,
        },
      ];
    if (
      field.reference &&
      ["teaching_groups", "subjects", "room_types"].includes(field.reference)
    ) {
      const options = Object.fromEntries(
        planning
          .rows(field.reference)
          .filter(
            (row) =>
              field.reference !== "teaching_groups" ||
              !scope ||
              row.school_year_id === scope.defaults.school_year_id,
          )
          .map((row) => [
            String(row.id ?? row.code),
            field.reference === "teaching_groups" ? groupLabel(row) : rowLabel(row),
          ]),
      );
      return [
        {
          ...field,
          label: fieldLabels[name] ?? field.label,
          reference: undefined,
          options: Object.keys(options),
          optionLabels: options,
        },
      ];
    }
    return [{ ...field, label: fieldLabels[name] ?? field.label }];
  });
  if (equipmentControl)
    fields.push({
      name: "required_fixed_equipment",
      label: t("loads.equipment"),
      type: "object",
      nullable: false,
      required: false,
      control: equipmentControl,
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
    focused,
    clearFocus: () => setFocused(""),
    groupsAvailable,
    qualificationTeachers: planning
      .rows("users")
      .filter(
        (row) =>
          row.is_teacher === true || (Array.isArray(row.roles) && row.roles.includes("teacher")),
      ),
    qualificationSubjects: planning.rows("subjects"),
    incompleteOnly,
    setIncompleteOnly,
    teacherTotals: [...new Set(assignments.map((row) => String(row.teacher_id)))].map((id) => ({
      id,
      label: teacherName(id),
      value: data.loads
        .filter(
          (load) =>
            assignments.some(
              (row) => row.teacher_id === id && row.id === load.teaching_assignment_id,
            ) && weeks.some((week) => week.id === load.cycle_week_id),
        )
        .reduce((sum, load) => sum + Number(load.periods), 0),
    })),
    saveAssignment: async (body: Row) => {
      if (editor?.row && resource.parsePatch)
        await request("PATCH", resourcePath(resource, editor.row), {
          body: resource.parsePatch(body),
        });
      else
        await request("POST", resource.path, {
          body: resource.parseCreate({ ...body, teaching_plan_id: planId }),
        });
      await refresh();
      setEditor(null);
    },
    search,
    setSearch,
    teacher,
    setTeacher,
    group,
    setGroup,
    groupOptions,
    editor,
    setEditor,
    assignments,
    weeks,
    label,
    teacherName,
    rows,
    missing,
    fields,
    equipmentControl,
  };
}
