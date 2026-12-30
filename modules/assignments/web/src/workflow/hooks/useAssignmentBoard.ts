import type { AssignmentRead } from "@bod/api-client";

import { textMatcher, useAuthUser, usePermissions, useQueryValue } from "@bod/core";

import { useAssignments } from "./useAssignments";

const teacherGroups = ["published", "past", "preparing", "history"] as const;
const studentGroups = ["returned", "todo", "locked", "submitted", "history"] as const;

function teacherGroup(row: AssignmentRead, now: number): (typeof teacherGroups)[number] {
  if (row.status === "draft") return "preparing";
  if (row.status !== "published") return "history";
  return Date.parse(row.due_at) < now ? "past" : "published";
}

function studentGroup(row: AssignmentRead): (typeof studentGroups)[number] {
  if (row.own_workflow_state === "submitted" || row.own_workflow_state === "reviewed")
    return "submitted";
  if (row.status !== "published") return "history";
  if (!row.can_submit) return "locked";
  // koncept muze prepsat stav, posledni odevzdani ale zustava vracene
  if (
    row.own_workflow_state === "returned" ||
    row.own_submissions?.[0]?.workflow_status === "returned"
  )
    return "returned";
  return "todo";
}

export function useAssignmentBoard() {
  const can = usePermissions();
  const user = useAuthUser();
  const canWrite = can("assignments.write");
  const teacher = canWrite || can("assignments.manage");
  const canSubmit = can("assignments.submit");
  const personal =
    !teacher && (canSubmit || (user?.active_context ?? user?.active_role) === "student");
  const canReview = (row: AssignmentRead) =>
    row.status === "published" &&
    (can("assignments.manage") || (canWrite && row.created_by === user?.id));
  const query = useAssignments();
  const [search, setSearch] = useQueryValue("search");
  const [groupId, setGroupId] = useQueryValue("assignmentGroup");
  const [subject, setSubject] = useQueryValue("subject");
  const [requested, setFilter] = useQueryValue("filter", "all");
  const filter =
    (teacher ? ["drafts"] : personal ? ["todo", "returned", "reviewed"] : []).includes(requested) ||
    ["upcoming", "past"].includes(requested)
      ? requested
      : "all";

  const matchesText = textMatcher(search);
  const now = Date.now();
  const rows = query.data ?? [];
  const subjects = [...new Map(rows.map((row) => [row.subject_id, row.subject_name])).entries()];
  const teachingGroups = [...new Map(rows.map((row) => [row.group_id, row.group_name])).entries()];
  const visible = rows.filter((row) => {
    if (teacher && groupId && row.group_id !== groupId) return false;
    if (subject && row.subject_id !== subject) return false;
    if (!matchesText(row.title, row.subject_name, row.group_name)) return false;
    if (filter === "todo") return ["todo", "returned"].includes(studentGroup(row));
    if (filter === "returned" || filter === "reviewed")
      return (
        row.own_submissions?.[0]?.workflow_status === filter || row.own_workflow_state === filter
      );
    if (filter === "drafts") return row.status === "draft";
    if (filter === "upcoming") return row.status === "published" && Date.parse(row.due_at) >= now;
    if (filter === "past") return row.status === "published" && Date.parse(row.due_at) < now;
    return true;
  });
  const order = personal ? studentGroups : teacherGroups;
  const groups = order.map((id) => ({ id, rows: [] as AssignmentRead[] }));
  for (const row of visible) {
    const id = personal ? studentGroup(row) : teacherGroup(row, now);
    groups.find((group) => group.id === id)?.rows.push(row);
  }
  for (const group of groups) {
    const newest = ["past", "submitted", "history", "locked"].includes(group.id);
    group.rows.sort((a, b) => (Date.parse(a.due_at) - Date.parse(b.due_at)) * (newest ? -1 : 1));
  }
  return {
    query,
    canWrite,
    canSubmit,
    personal,
    teacher,
    canReview,
    search,
    setSearch,
    subject,
    setSubject,
    filter,
    setFilter,
    subjects,
    teachingGroups,
    groupId,
    setGroupId,
    groups: groups.filter((group) => group.rows.length),
    visible,
  };
}
