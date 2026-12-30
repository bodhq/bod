import { useAuthUser, usePermissions } from "@bod/core";

export function useEventEditor() {
  const can = usePermissions();
  const user = useAuthUser();
  return (
    can("calendar.write") &&
    (can("school.manage") || (user?.active_context ?? user?.active_role) === "teacher")
  );
}
