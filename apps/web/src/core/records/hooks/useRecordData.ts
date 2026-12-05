"use client";
import type { Row } from "../types";

import { useQueries, useQuery } from "@tanstack/react-query";

import { recordQueries } from "@/core/records/queries";

import { useRecordCatalog } from "../catalog";
import { usePermissions } from "../hooks";

/** Complete, permission-aware records for a workflow; inaccessible records stay unavailable. */
export function useRecordData(ids: string[]) {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const queries = useQueries({
    queries: ids.map((id) => ({
      ...recordQueries.all(getResource(id)),
      enabled: can(getResource(id).permission),
    })),
  });
  const available = (id: string) => queries[ids.indexOf(id)]?.isSuccess ?? false;
  return {
    rows: (id: string): Row[] => queries[ids.indexOf(id)]?.data ?? [],
    available,
    loading: queries.some((query) => query.isLoading),
    errors: ids.filter((_, index) => queries[index]?.isError),
    retry: () =>
      Promise.all(
        queries
          .filter((_query, index) => can(getResource(ids[index] ?? "").permission))
          .map((query) => query.refetch()),
      ),
  };
}

/** The single-collection variant uses the same permission gate and cache identity. */
export function useRecordQuery(id: string) {
  const { getResource } = useRecordCatalog();
  const can = usePermissions();
  const resource = getResource(id);
  return useQuery({ ...recordQueries.all(resource), enabled: can(resource.permission) });
}
