import type { RegistryStudentRead, UserRead } from "@bod/api-client";

import { recordQueries, usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { registryQueries } from "../../registry/api";
import { hasLinkConflict } from "../../registry/students/identity";

type SchoolPerson = Pick<
  UserRead,
  | "id"
  | "first_name"
  | "last_name"
  | "display_name"
  | "email"
  | "phone"
  | "roles"
  | "is_active"
  | "avatar_url"
> & {
  username?: string;
  accountId: string | null;
  messageAccountId: string | null;
  registryId?: string;
  recordCode?: string | null;
};

function indexPeople(accounts: UserRead[], students: RegistryStudentRead[]) {
  const people = new Map<string, SchoolPerson>();
  for (const account of accounts) {
    if (!account.person_id) continue;
    people.set(account.person_id, {
      ...account,
      id: account.person_id,
      accountId: account.id,
      messageAccountId: account.is_active ? account.id : null,
    });
  }
  for (const student of students) {
    if (!student.person_id) continue;
    const person = people.get(student.person_id);
    people.set(student.person_id, {
      ...person,
      id: student.person_id,
      first_name: student.first_name,
      last_name: student.last_name,
      display_name: null,
      registryId: student.id,
      recordCode: student.record_code,
      accountId: person?.accountId ?? null,
      messageAccountId: hasLinkConflict(student) ? null : (student.dm_user_id ?? null),
      is_active: person?.is_active ?? true,
      email: person?.email ?? null,
      phone: person?.phone ?? null,
    });
  }
  return people;
}

export function useSchoolDirectory({
  withStudents = true,
  schoolYearId,
  classId,
}: {
  withStudents?: boolean;
  schoolYearId?: string;
  classId?: string;
} = {}) {
  const can = usePermissions();
  const readAccounts = can("users.manage");
  const readStudents = withStudents && can("registry.manage");
  const accounts = useQuery({ ...recordQueries.directory(), enabled: readAccounts });
  const registry = useQuery({
    ...registryQueries.students(true, "", { school_year_id: schoolYearId, class_id: classId }),
    enabled: readStudents,
  });
  const byPerson = useMemo(
    () =>
      indexPeople(
        readAccounts ? (accounts.data ?? []) : [],
        readStudents ? (registry.data ?? []) : [],
      ),
    [readAccounts, readStudents, accounts.data, registry.data],
  );
  return { accounts, registry: readStudents ? registry : undefined, byPerson };
}
