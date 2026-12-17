import { queryOptions, useQuery } from "@tanstack/react-query";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { getAccount } from "../api";

export function accountIdentityQuery(id: string) {
  return queryOptions({
    queryKey: ["access", "users", "identity", id],
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const row = await getAccount(id, signal);
      return (
        row && {
          id: row.id,
          name:
            row.display_name ||
            [row.first_name, row.last_name].filter(Boolean).join(" ") ||
            row.username,
          username: row.username,
          roles: row.roles,
          avatarUrl: row.avatar_url,
          active: row.is_active,
        }
      );
    },
  });
}

export function useAccountIdentity(id: string) {
  const can = usePermissions();
  const enabled = !!id && can("users.manage");
  const account = useQuery({ ...accountIdentityQuery(id), enabled });
  return enabled ? account.data : undefined;
}
