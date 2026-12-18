import { recordQueries, usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { peopleQueries } from "../api";

export function useSchoolDirectory({
  classId,
  schoolYearId,
  teachersOnly = false,
}: {
  classId?: string;
  schoolYearId?: string;
  teachersOnly?: boolean;
} = {}) {
  const can = usePermissions();
  const enrich = can("users.manage") && !teachersOnly;
  const accounts = useQuery({ ...recordQueries.directory(), enabled: enrich });
  const directory = useQuery({
    ...peopleQueries.directory({
      purpose: "school",
      class_id: classId,
      school_year_id: schoolYearId,
      school_role: teachersOnly ? "teacher" : classId || schoolYearId ? "student" : undefined,
    }),
    enabled: can("school.manage"),
  });
  const byPerson = useMemo(() => {
    const profiles = new Map(
      (enrich ? accounts.data : undefined)?.map((user) => [user.person_id, user]),
    );
    return new Map(
      directory.data?.map((person) => {
        const account = profiles.get(person.person_id);
        return [
          person.person_id,
          {
            id: person.person_id,
            first_name: person.first_name,
            last_name: person.last_name,
            display_name: account?.display_name,
            username: account?.username,
            email: account?.email,
            phone: account?.phone,
            avatar_url: account?.avatar_url,
            roles: person.school_roles,
            is_active: person.is_active,
            accountId: person.account_id ?? null,
            messageAccountId: person.dm_user_id ?? null,
            registryId: person.registry_student_id,
            recordCode: person.record_code,
          },
        ] as const;
      }),
    );
  }, [accounts.data, enrich, directory.data]);
  return { directory, byPerson };
}
