import type { FieldDefinition, Row } from "../types";

import { skipToken, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useRecordCatalog } from "../catalog";
import { recordQueries } from "../queries";

export function referenceRows(rows: Row[], key?: FieldDefinition["referenceKey"]): Row[] {
  if (!key) return rows;
  return rows.flatMap((row) => {
    const id = row[key];
    return typeof id === "string" && id ? [{ ...row, account_id: row.id, id }] : [];
  });
}

export function useRecordOptions(id: string, key?: FieldDefinition["referenceKey"]) {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const resource = resources.find((item) => item.id === id);
  const allowed = can(id === "users" ? "users.manage" : (resource?.permission ?? ""));
  const options =
    id === "users" ? recordQueries.directory() : resource && recordQueries.all(resource);
  const query = useQuery<Row[]>({
    queryKey: options?.queryKey ?? ["unavailable-record-options", id],
    queryFn: options?.queryFn ?? skipToken,
    enabled: allowed,
  });
  const rows = useMemo(
    () => (allowed ? referenceRows(query.data ?? [], key) : []),
    [allowed, query.data, key],
  );
  return { ...query, allowed, rows };
}
