import { addDays, searchText, today, useTranslation, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getAttendanceReview } from "../api";
import { attendancePeriodError } from "../attendance";
import { matchesReviewFilter, serverReviewFilter } from "../attendance-review";

export function useAttendanceReview() {
  const { t } = useTranslation("classbook");
  const [period, setPeriod] = useState(() => ({ from: addDays(today(), -29), to: today() }));
  const [filter, setFilter] = useState("unresolved");
  const [group, chooseGroup] = useState({ id: "", name: "" });
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState("");
  const [deadline, setDeadline] = useState("all");
  const serverFilter = serverReviewFilter(deadline === "all" ? filter : deadline);
  const rangeError =
    attendancePeriodError(period.from, period.to) ||
    (serverFilter !== "all" &&
    (Date.parse(addDays(period.to, 1)) - Date.parse(period.from)) / 86400000 > 366
      ? t("deadline.rangeLimit")
      : null);
  const query = useQuery({
    queryKey: [...workspaceKey, "attendance-review", period.from, period.to, serverFilter],
    queryFn: ({ signal }) =>
      getAttendanceReview({ from: period.from, to: addDays(period.to, 1) }, signal, serverFilter),
    enabled: !rangeError,
  });
  const records = [...(query.data ?? [])].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id),
  );
  const groupNames = new Map(records.map((row) => [row.group_id, row.group_name]));
  if (group.id && !groupNames.has(group.id)) groupNames.set(group.id, group.name);
  const groups = [...groupNames.entries()].sort((a, b) => a[1].localeCompare(b[1], "cs"));
  const term = searchText(search);
  const visible = records.filter(
    (row) =>
      (!group.id || row.group_id === group.id) &&
      searchText(row.student_name).includes(term) &&
      matchesReviewFilter(row, filter) &&
      matchesReviewFilter(row, deadline),
  );
  type ReviewRecord = (typeof records)[number];
  const grouped = new Map<string, [ReviewRecord, ...ReviewRecord[]]>();
  for (const record of visible) {
    const list = grouped.get(record.student_id);
    if (list) list.push(record);
    else grouped.set(record.student_id, [record]);
  }
  const students = [...grouped]
    .map(([id, rows]) => ({
      id,
      name: rows[0].student_name,
      records: rows,
      groups: [...new Set(rows.map((row) => row.group_name))].join(", "),
      request: rows.every(
        (row) =>
          row.can_decide && row.excuse_state === "pending" && row.request_id === rows[0].request_id,
      )
        ? rows[0].request_id
        : null,
    }))
    .sort(
      (a, b) =>
        Date.parse(a.records[0].starts_at) - Date.parse(b.records[0].starts_at) ||
        a.name.localeCompare(b.name, "cs"),
    );
  return {
    period,
    setPeriod,
    filter,
    setFilter,
    group: group.id,
    setGroup: (id: string) => chooseGroup({ id, name: groupNames.get(id) ?? "" }),
    search,
    setSearch,
    student,
    setStudent,
    rangeError,
    query,
    records,
    deadline,
    setDeadline,
    visible,
    groups,
    students,
  };
}
