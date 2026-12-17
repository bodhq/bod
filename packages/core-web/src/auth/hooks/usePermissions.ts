import { useCallback } from "react";

import { useAuthUser } from "../store";

export function usePermissions() {
  const user = useAuthUser();
  return useCallback(
    (permission: string) =>
      !user?.must_change_password && !!user?.permissions?.includes(permission),
    [user],
  );
}
