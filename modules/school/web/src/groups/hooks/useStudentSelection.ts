import type { Row } from "@bod/core";
import type { GroupContext } from "../membership";

import { rowLabel, useTranslation } from "@bod/core";
import { useState } from "react";

import {
  buildStudentRoster,
  filterStudentRoster,
  type GroupStudent,
  type StudentRosterFilters,
  type StudentRosterRow,
} from "../group-roster";

const initial: StudentRosterFilters = {
  search: "",
  classId: "",
  specializationId: "",
  groupId: "",
  enrollment: "enrolled",
  status: "active",
  selectedOnly: false,
};

export interface StudentSelectionOptions {
  students: GroupStudent[];
  classes: Row[];
  specializations: Row[];
  context: GroupContext;
  selected: string[];
  onChange: (ids: string[]) => void;
}

export function useStudentSelection({
  students,
  classes,
  specializations,
  context,
  selected,
  onChange,
}: StudentSelectionOptions) {
  const { t, i18n } = useTranslation("school");
  const [filters, setFilters] = useState(initial);
  const [sort, setSort] = useState<{
    field: "name" | "classIds" | "specializationIds";
    descending: boolean;
  }>({ field: "name", descending: false });
  const change = (key: keyof StudentRosterFilters, value: string | boolean) =>
    setFilters((previous) => ({ ...previous, [key]: value }));
  const labels = (ids: string[], rows: Row[]) =>
    ids
      .map((id) => {
        const row = rows.find((row) => String(row.id) === id);
        return row ? rowLabel(row) : t("selection.unavailable");
      })
      .join(", ") || "—";
  const roster = buildStudentRoster(
    students,
    context,
    classes.map((row) => String(row.id)),
  );
  const rows = filterStudentRoster(roster, filters, selected).sort((a, b) => {
    const value = (row: StudentRosterRow) =>
      sort.field === "name"
        ? row.name
        : labels(row[sort.field], sort.field === "classIds" ? classes : specializations);
    return (
      (sort.descending ? -1 : 1) *
      value(a).localeCompare(value(b), i18n.resolvedLanguage, { numeric: true })
    );
  });
  const available = rows.filter((row) => row.active).map((row) => row.id);
  const all = available.length > 0 && available.every((id) => selected.includes(id));
  const some = available.some((id) => selected.includes(id));
  const selectFiltered = () => onChange([...new Set([...selected, ...available])]);
  const sortBy = (field: typeof sort.field) =>
    setSort((previous) => ({
      field,
      descending: previous.field === field && !previous.descending,
    }));
  const selectedOutside = selected.filter((id) => !rows.some((row) => row.id === id)).length;
  const advancedCount = (["specializationId", "groupId", "enrollment", "status"] as const).filter(
    (key) => filters[key] !== initial[key],
  ).length;
  return {
    advancedCount,
    resetFilters: () => setFilters(initial),
    filters,
    setFilters,
    sort,
    change,
    labels,
    roster,
    rows,
    available,
    all,
    some,
    selectFiltered,
    sortBy,
    selectedOutside,
  };
}
