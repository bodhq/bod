import { usePermissions, useRecordScope } from "@bod/core";

export function useCanImportStudents(registry = false) {
  const can = usePermissions();
  const scope = useRecordScope();
  return (
    can("school.manage") &&
    can(registry ? "people.manage" : "users.manage") &&
    (registry || !!scope)
  );
}
