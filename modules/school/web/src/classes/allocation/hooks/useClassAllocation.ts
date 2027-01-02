import type {
  ClassAllocationInput,
  ClassAllocationPreview,
  ClassAllocationResult,
  PlannedClass,
  PlannedStudent,
} from "@bod/api-client";

import { zClassAllocationInput } from "@bod/api-client/zod.gen";
import { searchText, useAuthStore, useRecordScope, useTranslation } from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useUnassignedStudents } from "../../../groups/hooks/useUnassignedStudents";
import { previewAllocation, useAllocationCommand } from "../api";
import { limits, matchesAllocation, matchesCreatedClasses } from "../contract";

const newClass = (): PlannedClass => ({
  key: crypto.randomUUID(),
  name: "",
  capacity: 30,
  grade_level: 1,
  class_teacher_id: null,
});

export function useClassAllocation() {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const year = String(scope?.defaults.school_year_id ?? "");
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const [classes, setClasses] = useState<PlannedClass[]>(() => [newClass()]);
  const [date, setDate] = useState(scope?.interval.start ?? "");
  const [students, setStudents] = useState<PlannedStudent[]>([]);
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<{
    request: ClassAllocationInput;
    data: ClassAllocationPreview;
  } | null>(null);
  const [result, setResult] = useState<ClassAllocationResult | null>(null);
  const initial = useRef(JSON.stringify({ classes, date, students })).current;
  const dirty = !result && initial !== JSON.stringify({ classes, date, students });
  const candidates = useUnassignedStudents(year, date);
  const visible = (candidates.data ?? []).filter((row) =>
    searchText(row.name).includes(searchText(search)),
  );
  const validClasses =
    !!year &&
    !!date &&
    date >= (scope?.interval.start ?? "") &&
    date < (scope?.interval.end ?? "") &&
    zClassAllocationInput.shape.classes.safeParse(
      classes.map((row) => ({ ...row, name: row.name.trim() })),
    ).success &&
    new Set(classes.map((row) => row.name.trim())).size === classes.length;
  const checkSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("allocation.sessionChanged"));
  };
  const prepare = useMutation({
    retry: false,
    mutationFn: async () => {
      checkSession();
      const request: ClassAllocationInput = {
        school_year_id: year,
        effective_on: date,
        classes: classes.map((row) => ({ ...row, name: row.name.trim() })),
        students,
      };
      const data = await previewAllocation(request);
      checkSession();
      if (!matchesAllocation(request, data)) throw new Error(t("allocation.stale"));
      return { request, data };
    },
    onSuccess: (value) => {
      setSnapshot(value);
      setStep(2);
      setOffset(0);
    },
  });
  const command = useAllocationCommand();
  const confirm = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!snapshot?.data.confirmation_available) throw new Error(t("allocation.blocked"));
      checkSession();
      const saved = await command({
        ...snapshot.request,
        expected_revision: snapshot.data.preview_revision,
      });
      checkSession();
      if (!matchesCreatedClasses(snapshot.data, saved)) throw new Error(t("allocation.stale"));
      return saved;
    },
    onSuccess: setResult,
  });
  const removeClass = (key: string) => {
    setClasses((rows) => rows.filter((row) => row.key !== key));
    setStudents((rows) =>
      rows.map((row) => ({
        ...row,
        selected_class_key: row.selected_class_key === key ? null : row.selected_class_key,
        allowed_class_keys: row.allowed_class_keys?.filter((item) => item !== key) ?? null,
      })),
    );
  };
  const select = (id: string, selected: boolean) =>
    setStudents((rows) =>
      selected
        ? rows.some((row) => row.student_id === id) || rows.length >= limits.students
          ? rows
          : [...rows, { student_id: id, allowed_class_keys: null, selected_class_key: null }]
        : rows.filter((row) => row.student_id !== id),
    );
  const updateStudent = (id: string, update: Partial<PlannedStudent>) =>
    setStudents((rows) => rows.map((row) => (row.student_id === id ? { ...row, ...update } : row)));
  return {
    t,
    scope,
    year,
    date,
    setDate,
    classes,
    setClasses,
    addClass: () => setClasses((rows) => [...rows, newClass()]),
    removeClass,
    students,
    setStudents,
    select,
    updateStudent,
    step,
    setStep,
    search,
    setSearch,
    offset,
    setOffset,
    editing,
    setEditing,
    snapshot,
    result,
    prepare,
    confirm,
    candidates,
    visible,
    validClasses,
    dirty,
    pending: prepare.isPending || confirm.isPending,
  };
}

export type AllocationModel = ReturnType<typeof useClassAllocation>;
