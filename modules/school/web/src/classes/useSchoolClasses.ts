import type { Row } from "@bod/core";

import {
  recordQueries,
  removeRow,
  request,
  resourcePath,
  rowLabel,
  searchText,
  useConfirm,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

export function useSchoolClasses() {
  const { getResource } = useRecordCatalog();
  const { t } = useTranslation("school");
  const confirm = useConfirm();
  const scope = useRecordScope();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const resource = getResource("classes");
  const classes = useQuery(recordQueries.all(resource));
  const enrollments = useQuery(recordQueries.all(getResource("class_enrollments")));
  const accounts = useQuery({ ...recordQueries.directory(), enabled: can("users.manage") });
  const [record, setRecord] = useQueryValue("record", "");
  const [search, setSearchQuery] = useQueryValue("classSearch");
  const setSearch = (value: string) => setSearchQuery(value, {}, { replace: true });
  const [editor, setEditor] = useState<Row | null>(null);
  const yearId = scope?.defaults.school_year_id;
  const visible = (classes.data ?? []).filter((row) => row.school_year_id === yearId);
  const selected = visible.find((row) => row.id === record);
  const teachers = (accounts.data ?? []).filter(
    (user) =>
      user.roles?.includes("teacher") && (user.is_active || user.id === editor?.class_teacher_id),
  );
  const teacherOptions = Object.fromEntries(teachers.map((user) => [user.id, rowLabel(user)]));
  const fields = ["name", "grade_level", "class_teacher_id", "school_year_id"].flatMap((name) => {
    const field = resource.fields.find((item) => item.name === name);
    if (!field || (name === "class_teacher_id" && !can("users.manage"))) return [];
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
      onConfirm: async () => {
        await removeRow(resource, selected);
        await refresh();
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
    accounts,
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
    canManageUsers: can("users.manage"),
    filtered: visible.filter((row) =>
      searchText(`${rowLabel(row)} ${teacherOptions[String(row.class_teacher_id)] ?? ""}`).includes(
        searchText(search),
      ),
    ),
    teacherOptions,
    studentCount: (id: unknown) =>
      new Set(
        (enrollments.data ?? []).filter((row) => row.class_id === id).map((row) => row.student_id),
      ).size,
  };
}
