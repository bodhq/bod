import type { TeachingChoice } from "@bod/api-client";

import { candidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGet } from "@bod/api-client/sdk.gen";
import { zCandidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGetQuery as candidatesQuery } from "@bod/api-client/zod.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  today,
  useAuthUser,
  usePermissions,
  useRecordOptions,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { groupMembers } from "../../groups/membership";
import { schoolRole } from "../../workspace/roles";
import { useTeachingChoices } from "./useTeachingChoices";

interface RosterGroup {
  id: string;
  name: string;
  members: Set<string>;
  kind: "class" | "group";
  course?: TeachingChoice;
  candidateGroupId?: string;
}

export function useRosterGroups() {
  const classes = useRecordOptions("classes");
  const groups = useRecordOptions("teaching_groups");
  const enrollments = useRecordOptions("class_enrollments");
  const memberships = useRecordOptions("teaching_group_memberships");
  const day = today();
  const user = useAuthUser();
  const canInspect = usePermissions()("school.manage");
  const teacher = schoolRole(user) === "teacher";
  const teaching = useTeachingChoices(day, teacher);
  return useMemo(() => {
    const choices: RosterGroup[] = [];
    for (const course of teacher && teaching.allowed ? (teaching.data ?? []) : []) {
      if (choices.some((row) => row.id === course.group_id)) continue;
      choices.push({
        id: course.group_id,
        course,
        name: course.group_name,
        members: new Set(course.students.map((row) => row.id)),
        kind: "group",
      });
    }
    if (!classes.allowed && !groups.allowed) return choices;
    const context = {
      from: day,
      to: addDays(day, 1),
      groups: groups.rows,
      memberships: memberships.rows,
      enrollments: enrollments.rows,
      membershipAvailable: memberships.isSuccess,
    };
    if (classes.allowed && enrollments.allowed && enrollments.isSuccess) {
      const current = new Map<string, Set<string>>();
      for (const row of enrollments.rows) {
        if (
          (row.valid_from && String(row.valid_from) > day) ||
          (row.valid_to && String(row.valid_to) <= day)
        )
          continue;
        const id = String(row.class_id);
        const students = current.get(id) ?? new Set<string>();
        students.add(String(row.student_id));
        current.set(id, students);
      }
      for (const row of classes.rows) {
        const members = current.get(String(row.id));
        if (!members?.size) continue;
        const group =
          canInspect &&
          groups.allowed &&
          groups.rows.find(
            (item) =>
              item.membership_mode === "class_enrollment" && item.source_class_id === row.id,
          );
        choices.push({
          id: String(row.id),
          name: String(row.name),
          members,
          kind: "class",
          candidateGroupId: group ? String(group.id) : undefined,
        });
      }
    }
    if (groups.allowed && memberships.allowed && memberships.isSuccess) {
      for (const row of groups.rows) {
        if (
          row.membership_mode === "class_enrollment" ||
          choices.some((item) => item.id === row.id)
        )
          continue;
        const members = new Set(
          groupMembers(row.id, context).map((entry) => String(entry.student_id)),
        );
        if (members.size)
          choices.push({
            id: String(row.id),
            name: String(row.name),
            members,
            kind: "group",
            candidateGroupId: canInspect ? String(row.id) : undefined,
          });
      }
    }
    return choices;
  }, [
    teacher,
    canInspect,
    teaching.data,
    teaching.allowed,
    classes.allowed,
    classes.rows,
    day,
    enrollments.allowed,
    enrollments.isSuccess,
    enrollments.rows,
    groups.allowed,
    groups.rows,
    memberships.allowed,
    memberships.isSuccess,
    memberships.rows,
  ]);
}

export function useRosterAccounts(groupId?: string) {
  const day = today();
  const can = usePermissions();
  return useQuery({
    queryKey: [...workspaceKey, "roster-accounts", groupId, day],
    enabled: !!groupId && can("school.manage"),
    gcTime: 0,
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) => {
          const page = apiData(
            await candidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGet({
              client: apiClient,
              signal,
              path: { group_id: groupId ?? "" },
              query: { on_date: day, offset, limit },
            }),
          );
          return page.map(({ student_id, account_id }) => ({ student_id, account_id }));
        },
        signal,
        { pageSize: maxPageSize(candidatesQuery) },
      ),
  });
}
