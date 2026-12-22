import type { Row } from "@bod/core";

import { i18n } from "@bod/core";

export function groupCategory(group: Row) {
  if (group.membership_mode === "class_enrollment") return i18n.t("school:groups.classGroup");
  if (group.membership_mode === "explicit") return i18n.t("school:groups.customGroup");
  return undefined;
}

export interface GroupContext {
  groups: Row[];
  memberships: Row[];
  enrollments: Row[];
  from: string;
  to: string;
  membershipAvailable: boolean;
}

const start = (row: Row) => String(row.valid_from ?? "0000-01-01");
const end = (row: Row) => String(row.valid_to ?? "9999-12-31");

// vazby pocitame z identifikatoru a pruniku obdobi, nazev skupiny muze byt vlastni
export function groupClassNames(context: GroupContext, classes: Row[]) {
  const names = new Map(classes.map((row) => [row.id, String(row.name ?? "")]));
  const groups = new Map(context.groups.map((row) => [row.id, row]));
  for (const group of context.groups) {
    if (
      group.membership_mode !== "explicit" &&
      group.source_class_id &&
      !names.has(group.source_class_id) &&
      group.name
    )
      names.set(group.source_class_id, String(group.name));
  }
  const linked = new Map<unknown, Set<string>>();
  function add(group: unknown, id: unknown) {
    const name = names.get(id);
    if (!name) return;
    const set = linked.get(group) ?? new Set<string>();
    set.add(name);
    linked.set(group, set);
  }
  for (const group of groups.values()) {
    if (group.source_class_id) add(group.id, group.source_class_id);
    if (Array.isArray(group.class_ids)) for (const id of group.class_ids) add(group.id, id);
  }
  if (context.membershipAvailable) {
    const enrolled = new Map<unknown, Row[]>();
    for (const row of context.enrollments) {
      if (!names.has(row.class_id)) continue;
      const rows = enrolled.get(row.student_id) ?? [];
      rows.push(row);
      enrolled.set(row.student_id, rows);
    }
    for (const member of context.memberships) {
      if (!groups.has(member.group_id)) continue;
      for (const row of enrolled.get(member.student_id) ?? []) {
        const from = [context.from, start(member), start(row)].sort().at(-1) ?? "";
        const to = [context.to, end(member), end(row)].sort()[0] ?? "";
        if (from < to) add(member.group_id, row.class_id);
      }
    }
  }
  return (id: unknown) =>
    [...(linked.get(id) ?? [])]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .join(", ");
}

const memberCache = new WeakMap<GroupContext, Map<unknown, Row[]>>();
const overlapCache = new WeakMap<GroupContext, Map<string, string[]>>();

export function groupMembers(groupId: unknown, context: GroupContext) {
  let cache = memberCache.get(context);
  if (!cache) {
    cache = new Map();
    memberCache.set(context, cache);
  }
  const cached = cache.get(groupId);
  if (cached) return cached;
  const group = context.groups.find((row) => row.id === groupId);
  if (!group) return [];
  const members = (
    group.membership_mode === "class_enrollment"
      ? context.enrollments.filter((row) => row.class_id === group.source_class_id)
      : context.memberships.filter((row) => row.group_id === groupId)
  ).filter((row) => start(row) < context.to && context.from < end(row));
  cache.set(groupId, members);
  return members;
}

// Membership intervals must overlap each other, not just the school year.
export function sharedStudents(a: unknown, b: unknown, context: GroupContext) {
  let cache = overlapCache.get(context);
  if (!cache) {
    cache = new Map();
    overlapCache.set(context, cache);
  }
  const key = [String(a), String(b)].sort().join(":");
  const cached = cache.get(key);
  if (cached) return cached;
  const right = groupMembers(b, context);
  const shared = [
    ...new Set(
      groupMembers(a, context)
        .filter((left) =>
          right.some(
            (row) =>
              row.student_id === left.student_id &&
              ([start(left), start(row), context.from].sort().at(-1) ?? "") <
                ([end(left), end(row), context.to].sort()[0] ?? ""),
          ),
        )
        .map((row) => String(row.student_id)),
    ),
  ];
  cache.set(key, shared);
  return shared;
}

export function groupScopeIds(groupId: string, context: GroupContext, divisions: Row[] = []) {
  const selected = context.groups.find((group) => group.id === groupId);
  const ids = new Set([groupId]);
  if (!selected?.source_class_id) return ids;
  const ownDivisions = new Set(
    divisions
      .filter((division) => division.class_id === selected.source_class_id)
      .map((division) => division.id),
  );
  for (const group of context.groups) {
    if (
      group.source_class_id === selected.source_class_id ||
      (Array.isArray(group.class_ids) && group.class_ids.includes(selected.source_class_id)) ||
      ownDivisions.has(group.division_id) ||
      (context.membershipAvailable && sharedStudents(groupId, group.id, context).length > 0)
    )
      ids.add(String(group.id));
  }
  return ids;
}
