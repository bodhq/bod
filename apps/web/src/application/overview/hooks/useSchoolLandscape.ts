import { recordQueries, usePermissions, useRecordCatalog } from "@bod/core";
import { useQueries } from "@tanstack/react-query";

const collections = [
  "school_years",
  "classes",
  "teaching_groups",
  "rooms",
  "room_types",
  "teaching_plans",
];

export function useSchoolLandscape() {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const allowed = collections.filter((id) => can(getResource(id).permission));
  const queries = useQueries({
    queries: allowed.map((id) => recordQueries.all(getResource(id))),
  });
  const rows = (id: string) => queries[allowed.indexOf(id)]?.data ?? [];
  return { allowed, queries, rows };
}
