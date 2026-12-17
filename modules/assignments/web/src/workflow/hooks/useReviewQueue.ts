import { searchText, useQueryValue } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { assignmentWorkflowQueries } from "../api";

const states = ["all", "submitted", "returned", "reviewed", "missing"] as const;
const pageSize = 48;
export function useReviewQueue(id: string, enabled: boolean, selected: string) {
  const query = useQuery({ ...assignmentWorkflowQueries.recipients(id), enabled });
  const [requested, setState] = useQueryValue("progressState");
  const [search, setSearch] = useQueryValue("progressSearch");
  const [page, setPage] = useQueryValue("progressPage");
  const state = states.find((current) => current === requested) ?? "all";
  const rows = query.data ?? [];
  const needle = searchText(search.trim());
  const matches = rows.filter(
    (row) => !needle || searchText(row.student_name ?? "").includes(needle),
  );
  const count = (value: typeof state) =>
    value === "all" ? matches.length : matches.filter((row) => row.state === value).length;
  const filtered = matches
    .filter((row) => state === "all" || row.state === state)
    .sort((a, b) => states.indexOf(a.state) - states.indexOf(b.state));
  const offset = Math.min(
    /^\d{1,6}$/.test(page) ? Number(page) * pageSize : 0,
    Math.max(0, Math.floor((filtered.length - 1) / pageSize) * pageSize),
  );
  const pending = filtered.filter(
    (row) => row.next_action === "review_submission" && row.submission_id,
  );
  const selectedPosition = filtered.findIndex((row) => row.submission_id === selected);
  const next =
    filtered
      .slice(selectedPosition + 1)
      .find((row) => row.next_action === "review_submission" && row.submission_id) ??
    pending.find((row) => row.submission_id !== selected);
  return {
    query,
    states,
    state,
    search,
    setState,
    setSearch,
    setPage,
    count,
    offset,
    pageSize,
    matched: filtered.length,
    students: filtered.slice(offset, offset + pageSize),
    submitted: rows.filter((row) => row.submission_id).length,
    total: rows.length,
    pending: pending.length,
    next: next?.submission_id,
    current: rows.find((row) => row.submission_id === selected),
  };
}
