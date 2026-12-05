"use client";
import { useQueries } from "@tanstack/react-query";

import { useRecordCatalog } from "@/core/records/catalog";
import { usePermissions } from "@/core/records/hooks";
import { recordQueries } from "@/core/records/queries";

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
