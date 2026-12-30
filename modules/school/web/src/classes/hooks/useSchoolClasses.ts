import type { Row } from "@bod/core";

import {
  recordQueries,
  request,
  resourcePath,
  rowLabel,
  searchText,
  today,
  useConfirm,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useRecordScope,
  useRemoveRecord,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { peopleQueries } from "../../people/api";
import { useSchoolDirectory } from "../../people/hooks/useSchoolDirectory";

export function useSchoolClasses() {
  const { getResource } = useRecordCatalog();
  const { t } = useTranslation("school");
  const confirm = useConfirm();
  const scope = useRecordScope();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const removeRecord = useRemoveRecord();
  const resource = getResource("classes");
  const classes = useQuery(recordQueries.all(resource));
  const enrollments = useQuery(recordQueries.all(getResource("class_enrollments")));
  const [record, setRecord] = useQueryValue("record", "");
  const [search, setSearchQuery] = useQueryValue("classSearch");
  const setSearch = (value: string) => setSearchQuery(value, {}, { replace: true });
  const [editor, setEditor] = useState<Row | null>(null);
  const yearId = scope?.defaults.school_year_id;
  const visible = (classes.data ?? []).filter((row) => row.school_year_id === yearId);
  const classIds = new Set(visible.map((row) => String(row.id)));
  const selected = visible.find((row) => row.id === record);
  const needle = searchText(search);
  const canFindStudent = can("school.manage");
  const { directory: teachersQuery, byPerson } = useSchoolDirectory({ teachersOnly: true });
  const searchStudents = canFindStudent && !!needle && !!yearId;
  const students = useQuery({
    ...peopleQueries.directory({
      purpose: "school",
      school_year_id: String(yearId ?? ""),
      school_role: "student",
      q: search.trim(),
    }),
    enabled: searchStudents,
  });
  const studentNames = new Map(
    (searchStudents ? students.data : undefined)?.map((row) => [
      row.person_id,
      [row.first_name, row.last_name].filter(Boolean).join(" ") || row.record_code,
    ]),
  );
  const classMembers = new Map<string, Set<string>>();
  const studentMatches = new Map<string, { name: string; from: string; to: string }[]>();
  for (const enrollment of enrollments.data ?? []) {
    const classId = String(enrollment.class_id);
    if (!classIds.has(classId)) continue;
    const studentId = String(enrollment.student_id);
    const members = classMembers.get(classId) ?? new Set<string>();
    members.add(studentId);
    classMembers.set(classId, members);
    const name = studentNames.get(studentId);
    if (!name || !needle) continue;
    const matches = studentMatches.get(classId) ?? [];
    matches.push({
      name,
      from: String(enrollment.valid_from),
      to: String(enrollment.valid_to ?? ""),
    });
    studentMatches.set(classId, matches);
  }
  const teachers = [...byPerson.values()].filter(
    (user) =>
      user.roles?.includes("teacher") && (user.is_active || user.id === editor?.class_teacher_id),
  );
  const teacherOptions = Object.fromEntries(
    teachers.map((user) => [user.id, rowLabel(user) || user.recordCode]),
  );
  const matchesClass = (row: Row) =>
    searchText(`${rowLabel(row)} ${teacherOptions[String(row.class_teacher_id)] ?? ""}`).includes(
      needle,
    );
  const filtered = visible.flatMap((row) => {
    const id = String(row.id);
    const matches = matchesClass(row) ? [] : studentMatches.get(id);
    if (!matches) return [];
    return [
      {
        id,
        name: rowLabel(row),
        grade: row.grade_level == null ? null : String(row.grade_level),
        teacher: row.class_teacher_id
          ? (teacherOptions[String(row.class_teacher_id)] ?? t("classes.teacherUnavailable"))
          : null,
        count: classMembers.get(id)?.size ?? 0,
        names: [...new Set(matches.map(({ name }) => name))].slice(0, 3),
      },
    ];
  });
  const selectedMatches =
    selected && !matchesClass(selected) ? (studentMatches.get(String(selected.id)) ?? []) : [];
  const currentDay = today();
  const matchDay = selectedMatches.find(
    (row) => row.from <= currentDay && (!row.to || row.to > currentDay),
  )
    ? currentDay
    : selectedMatches[0]?.from;
  const fields = ["name", "grade_level", "class_teacher_id", "school_year_id"].flatMap((name) => {
    const field = resource.fields.find((item) => item.name === name);
    if (!field || (name === "class_teacher_id" && !can("school.manage"))) return [];
    return [
      name === "class_teacher_id"
        ? {
            ...field,
            reference: undefined,
            options: Object.keys(teacherOptions),
            optionLabels: teacherOptions,
          }
        : field,
    ];
  });
  function remove() {
    if (!selected) return;
    confirm({
      title: t("classes.removeTitle"),
      description: t("classes.removeDescription", { name: rowLabel(selected) }),
      confirmLabel: t("classes.remove"),
      destructive: true,
      feedback: "removed",
      onConfirm: async () => {
        await removeRecord(resource, selected);
        setRecord("");
      },
    });
  }
  async function save(body: Row) {
    const row = await request<Row>(
      editor?.id ? "PATCH" : "POST",
      editor?.id ? resourcePath(resource, editor) : resource.path,
      {
        body:
          editor?.id && resource.parsePatch
            ? resource.parsePatch(body)
            : resource.parseCreate(body),
      },
    );
    await refresh();
    setEditor(null);
    setRecord(String(row.id));
  }
  return {
    classes,
    enrollments,
    teachersQuery,
    students: searchStudents ? students : undefined,
    scope,
    yearId,
    selected,
    setRecord,
    search,
    setSearch,
    editor,
    setEditor,
    fields,
    save,
    remove,
    canAssignTeachers: can("school.manage"),
    filtered,
    rosterSearch: selectedMatches.length ? search : "",
    matchDay,
    teacherOptions,
  };
}
