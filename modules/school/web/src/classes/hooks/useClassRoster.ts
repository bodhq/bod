import type { Row } from "@bod/core";

import {
  addDays,
  clampPageOffset,
  i18n as moduleI18n,
  recordQueries,
  request,
  searchText,
  today,
  useCommandSession,
  useTranslation as useModuleTranslation,
  usePermissions,
  useRecordCatalog,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useUnassignedStudents } from "../../groups/hooks/useUnassignedStudents";
import { useSchoolDirectory } from "../../people/hooks/useSchoolDirectory";
import { studentQueries } from "../../students/api";

export function useClassRoster({
  classroom,
  initialSearch = "",
  initialDay = "",
}: {
  classroom: Row;
  initialSearch?: string;
  initialDay?: string;
}) {
  useModuleTranslation("school");
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const checkSession = useCommandSession();
  const client = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const [editingRange, setEditingRange] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [saved, setSaved] = useState(0);
  const [selectedDay, setSelectedDay] = useState(initialDay);
  const [offset, setOffset] = useState(0);
  const [studentSearch, setStudentSearch] = useState(initialSearch);
  const [group, setGroup] = useState("");
  const resource = getResource("class_enrollments");
  const key = recordQueries.all(resource).queryKey;
  const { directory: directoryQuery, byPerson: directory } = useSchoolDirectory({
    classId: String(classroom.id),
  });
  const years = useQuery(recordQueries.all(getResource("school_years")));
  const enrollments = useQuery(recordQueries.all(resource));
  const year = years.data?.find((row) => row.id === classroom.school_year_id);

  const yearStart = String(year?.starts_on ?? ""),
    yearEnd = String(year?.ends_on ?? "");
  const lastDay = yearEnd ? addDays(yearEnd, -1) : "";
  const day =
    selectedDay || (today() < yearStart ? yearStart : today() > lastDay ? lastDay : today());
  const context = useQuery(studentQueries.classroom(String(classroom.id), year ? day : ""));
  const students = context.data ?? [];
  const groups = new Map(
    students.flatMap((row) => row.groups.map((item) => [item.id, item.name] as const)),
  );
  const needle = searchText(studentSearch);
  const matches = students.filter(
    (row) =>
      (!group || row.groups.some((item) => item.id === group)) &&
      (!needle ||
        searchText(`${row.name} ${directory.get(row.id)?.username ?? ""}`).includes(needle)),
  );
  const pageSize = 20;
  const page = clampPageOffset(offset, matches.length, pageSize);
  const rows = matches.slice(0, page + pageSize).map((row) => ({
    ...row,
    id: row.enrollment_id,
    student_id: row.id,
    class_id: classroom.id,
  }));
  const setDay = (value: string) => {
    setSelectedDay(value);
    setGroup("");
    setOffset(0);
  };
  const begins = adding ? periodStart : yearStart,
    ends = adding ? periodEnd : yearEnd;
  const occupied = new Set(
    (enrollments.data ?? [])
      .filter(
        (row) => String(row.valid_from) < ends && begins < String(row.valid_to ?? "9999-12-31"),
      )
      .map((row) => String(row.student_id)),
  );
  const pool = useUnassignedStudents(
    String(classroom.school_year_id),
    begins,
    adding && can("school.manage") && !!year,
  );
  const candidates = (pool.data ?? []).filter(
    (student) =>
      !occupied.has(student.id) &&
      searchText(`${student.name} ${student.record_code}`).includes(searchText(search)),
  );
  const assign = useMutation({
    mutationFn: async () => {
      if (!year) throw new Error(moduleI18n.t("school:copy.setThisClassSSchoolYearFirst"));
      if (
        !periodStart ||
        !periodEnd ||
        periodStart < yearStart ||
        periodEnd > yearEnd ||
        periodEnd <= periodStart
      )
        throw new Error(moduleI18n.t("school:copy.chooseAValidPeriodWithinThisClass"));
      try {
        for (const studentId of selected) {
          checkSession();
          if (occupied.has(studentId)) {
            setSelected((previous) => previous.filter((id) => id !== studentId));
            continue;
          }
          const created = await request<Row>("POST", resource.path, {
            body: resource.parseCreate({
              class_id: classroom.id,
              student_id: studentId,
              valid_from: periodStart,
              valid_to: periodEnd,
            }),
          });
          checkSession();
          client.setQueryData<Row[]>(key, (previous) => [...(previous ?? []), created]);
          setSelected((previous) => previous.filter((id) => id !== studentId));
          setSaved((count) => count + 1);
        }
        setAdding(false);
      } finally {
        checkSession();
        await refresh();
      }
    },
  });
  return {
    can,
    context,
    day,
    setDay,
    offset: page,
    setOffset,
    pageSize,
    directory,
    studentSearch,
    group,
    groups,
    matched: matches.length,
    filterStudents: (value: string) => {
      setStudentSearch(value);
      setOffset(0);
    },
    filterGroup: (value: string) => {
      setGroup(value);
      setOffset(0);
    },
    refresh,
    editingRange,
    setEditingRange,
    adding,
    setAdding,
    search,
    setSearch,
    selected,
    setSelected,
    periodStart,
    setPeriodStart,
    periodEnd,
    setPeriodEnd,
    saved,
    setSaved,
    resource,
    key,
    directoryQuery,
    years,
    enrollments,
    year,
    rows,
    yearStart,
    yearEnd,
    candidates,
    pool,
    assign,
  };
}
