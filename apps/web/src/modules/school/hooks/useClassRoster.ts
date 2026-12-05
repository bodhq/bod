"use client";
import type { Row } from "@/core/records/types";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { request } from "@/core/records/api";
import { useRecordCatalog } from "@/core/records/catalog";
import { rowLabel } from "@/core/records/format";
import { usePermissions, useWorkspaceRefresh } from "@/core/records/hooks";
import { recordQueries } from "@/core/records/queries";
import { searchText } from "@/core/search";

export function useClassRoster({ classroom }: { classroom: Row }) {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const client = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const [editingRange, setEditingRange] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [saved, setSaved] = useState(0);
  const resource = getResource("class_enrollments");
  const key = recordQueries.all(resource).queryKey;
  const accounts = useQuery({
    ...recordQueries.directory(),
    enabled: can("users.manage"),
  });
  const years = useQuery(recordQueries.all(getResource("school_years")));
  const enrollments = useQuery(recordQueries.all(resource));
  const year = years.data?.find((row) => row.id === classroom.school_year_id);
  const rows = (enrollments.data ?? []).filter((row) => row.class_id === classroom.id);
  const yearStart = String(year?.starts_on ?? ""),
    yearEnd = String(year?.ends_on ?? "");
  const begins = adding ? periodStart : yearStart,
    ends = adding ? periodEnd : yearEnd;
  const occupied = new Set(
    (enrollments.data ?? [])
      .filter((row) => String(row.valid_from) < ends && begins < String(row.valid_to))
      .map((row) => String(row.student_id)),
  );
  const candidates = (accounts.data ?? [])
    .filter((user) => user.is_active && user.roles?.includes("student") && !occupied.has(user.id))
    .filter((user) =>
      searchText(`${rowLabel(user)} ${user.username}`).includes(searchText(search)),
    );
  const assign = useMutation({
    mutationFn: async () => {
      if (!year) throw new Error("Nejprve nastavte školní rok této třídy.");
      if (
        !periodStart ||
        !periodEnd ||
        periodStart < yearStart ||
        periodEnd > yearEnd ||
        periodEnd <= periodStart
      )
        throw new Error("Vyberte platné období uvnitř školního roku této třídy.");
      try {
        for (const studentId of selected) {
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
          client.setQueryData<Row[]>(key, (previous) => [...(previous ?? []), created]);
          setSelected((previous) => previous.filter((id) => id !== studentId));
          setSaved((count) => count + 1);
        }
        setAdding(false);
      } finally {
        await refresh();
      }
    },
  });
  return {
    can,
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
    accounts,
    years,
    enrollments,
    year,
    rows,
    yearStart,
    yearEnd,
    candidates,
    assign,
  };
}
