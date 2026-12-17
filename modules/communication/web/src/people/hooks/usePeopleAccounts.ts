import { useRecordOptions, useRoleLabel } from "@bod/core";
import { useMemo } from "react";

export function usePeopleAccounts() {
  const users = useRecordOptions("users");
  const roleLabel = useRoleLabel();
  const accounts = useMemo(() => {
    const map = new Map<
      string,
      { personId?: string; handle?: string; avatar?: string; roles: string[] }
    >();
    if (users.allowed)
      for (const row of users.rows) {
        map.set(String(row.id), {
          personId: typeof row.person_id === "string" ? row.person_id : undefined,
          handle: typeof row.username === "string" ? `@${row.username}` : undefined,
          avatar: typeof row.avatar_url === "string" ? row.avatar_url : undefined,
          roles: Array.isArray(row.roles)
            ? row.roles.filter((role): role is string => typeof role === "string")
            : [],
        });
      }
    return map;
  }, [users.allowed, users.rows]);
  return { accounts, roleLabel, directory: users };
}
