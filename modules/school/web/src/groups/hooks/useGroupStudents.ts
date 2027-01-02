import type { Row } from "@bod/core";

import { listPeopleApiV1PeopleGet } from "@bod/api-client/sdk.gen";
import { zListPeopleApiV1PeopleGetQuery as listPeopleQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  recordQueries,
  rowLabel,
  usePermissions,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { type GroupStudent, studentFromAccount } from "../group-roster";
import { useUnassignedStudents } from "./useUnassignedStudents";

export function useGroupStudents(
  year: string,
  day: string,
  enrollments: Row[],
  memberships: Row[],
) {
  const can = usePermissions();
  const peopleAllowed = can("school.manage") && can("people.manage");
  const accountsAllowed = !peopleAllowed && can("school.manage") && can("users.manage");
  const people = useQuery({
    queryKey: [...workspaceKey, "group-student-names"],
    enabled: peopleAllowed,
    gcTime: 0,
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) => {
          const page = apiData(
            await listPeopleApiV1PeopleGet({
              client: apiClient,
              signal,
              query: { offset, limit },
            }),
          );
          return page.map((person) => ({
            id: person.id,
            name: rowLabel(person),
            identifier: person.record_code,
            active: person.is_active,
          }));
        },
        signal,
        { pageSize: maxPageSize(listPeopleQuery) },
      ),
  });
  const accounts = useQuery({ ...recordQueries.directory(), enabled: accountsAllowed });
  const unassigned = useUnassignedStudents(year, day, peopleAllowed);
  const roster = new Map<string, GroupStudent>();
  if (peopleAllowed) {
    // samotna existence osoby neznamena, ze je zak
    const ids = new Set((unassigned.data ?? []).map((row) => row.id));
    for (const row of enrollments) ids.add(String(row.student_id));
    for (const row of memberships) ids.add(String(row.student_id));
    for (const person of people.data ?? []) if (ids.has(person.id)) roster.set(person.id, person);
  } else if (accountsAllowed) {
    for (const account of accounts.data ?? []) {
      const student = studentFromAccount(account);
      if (student) roster.set(student.id, student);
    }
  }
  const sources = peopleAllowed ? [people, unassigned] : accountsAllowed ? [accounts] : [];
  return {
    allowed: sources.length > 0,
    ready: sources.length > 0 && sources.every((query) => query.isSuccess && !query.isFetching),
    error: sources.find((query) => query.isError)?.error,
    retry: () => {
      for (const query of sources) if (query.isError) void query.refetch();
    },
    roster,
  };
}
