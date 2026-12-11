import type { EnrollmentTransferPreviewRequest } from "@bod/api-client";

import {
  recordQueries,
  searchText,
  useRecordCatalog,
  useRecordScope,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { previewEnrollments, useEnrollmentCommand, useUnassignedStudents } from "./enrollment-api";
export function useBulkEnrollment() {
  const scope = useRecordScope();
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const year = String(scope?.defaults.school_year_id ?? "");
  const [date, setDate] = useState(scope?.interval.start ?? "");
  const classes = useQuery(recordQueries.all(getResource("classes")));
  const candidates = useUnassignedStudents(year, date);
  const command = useEnrollmentCommand();
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState(0);
  const availableClasses = (classes.data ?? []).filter((row) => row.school_year_id === year);
  const visible = (candidates.data ?? []).filter((student) =>
    searchText(student.name).includes(searchText(search)),
  );
  const body: EnrollmentTransferPreviewRequest = {
    school_year_id: year,
    effective_on: date,
    transfers: selected.map((student) => ({ student_id: student, target_class_id: target })),
    close_membership_ids: [],
    retire_enrollment_ids: [],
  };
  const preview = useMutation({ mutationFn: () => previewEnrollments(body) });
  const assign = useMutation({
    mutationFn: async () => {
      if (!preview.data?.confirmation_available) return;
      const result = await command.confirm({
        ...body,
        expected_revision: preview.data.preview_revision,
      });
      setSaved(result.rows.length);
      setSelected([]);
      preview.reset();
      await refresh();
      await candidates.refetch();
    },
  });
  useUnsavedChanges(selected.length > 0);
  return {
    scope,
    date,
    setDate: (value: string) => {
      setDate(value);
      setSelected([]);
      preview.reset();
      setOffset(0);
    },
    classes,
    candidates,
    availableClasses,
    target,
    setTarget,
    selected,
    setSelected,
    search,
    setSearch,
    offset,
    setOffset,
    visible,
    preview,
    assign,
    saved,
    setSaved,
  };
}
