import type { Row } from "@bod/core";

import { gradesApiV1GradingGradesGet } from "@bod/api-client/sdk.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  personIdFor,
  useRecordOptions,
} from "@bod/core";
import { groupMembers } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

export function useGradeRoster(groupId: string, groups: Row[], day: string, dates: string[]) {
  const memberships = useRecordOptions("teaching_group_memberships");
  const enrollments = useRecordOptions("class_enrollments");
  const group = groups.find((row) => row.id === groupId);
  const available =
    !!group &&
    (group.membership_mode === "class_enrollment" ? enrollments.isSuccess : memberships.isSuccess);
  const first = dates.reduce((a, b) => (a < b ? a : b), day);
  const last = dates.reduce((a, b) => (a > b ? a : b), day);
  return useMemo(() => {
    const periods = new Map<string, { from: string; to: string }[]>();
    if (available) {
      const members = groupMembers(groupId, {
        groups,
        memberships: memberships.rows,
        enrollments: enrollments.rows,
        from: first,
        to: addDays(last, 1),
        membershipAvailable: available,
      });
      for (const member of members) {
        const id = String(member.student_id);
        const ranges = periods.get(id) ?? [];
        ranges.push({ from: String(member.valid_from ?? ""), to: String(member.valid_to ?? "") });
        periods.set(id, ranges);
      }
    }
    const enrolled = (id: string, date: string) =>
      periods.get(id)?.some(({ from, to }) => from <= date && (!to || date < to));
    return {
      available,
      enrolled,
      students: [...periods.keys()].filter((id) => enrolled(id, day)),
    };
  }, [groupId, available, groups, memberships.rows, enrollments.rows, first, last, day]);
}

export function useGradeIdentities(ids: string[], studentName: (id: string) => string) {
  const accounts = useRecordOptions("users");
  const byStudent = new Map(
    (accounts.allowed ? accounts.rows : []).map((row) => [
      personIdFor({
        id: String(row.id),
        person_id: typeof row.person_id === "string" ? row.person_id : null,
      }),
      row,
    ]),
  );
  const occurrences = new Map<string, number>();
  for (const id of ids) {
    const name = studentName(id);
    occurrences.set(name, (occurrences.get(name) ?? 0) + 1);
  }
  const handle = (id: string) =>
    (occurrences.get(studentName(id)) ?? 0) > 1 ? byStudent.get(id)?.username : null;
  function studentLabel(id: string) {
    const username = handle(id);
    return username ? `${studentName(id)} (${String(username)})` : studentName(id);
  }
  return { byStudent, handle, studentLabel };
}

export function useGradebook(enabled = true) {
  const query = useQuery({
    queryKey: ["grading", "book"],
    enabled,
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) =>
          apiData(
            await gradesApiV1GradingGradesGet({
              client: apiClient,
              signal,
              query: { offset, limit },
            }),
          ),
        signal,
      ),
  });
  return { query };
}
