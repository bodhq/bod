import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { request } from "../../records/api";
import { PAGE_SIZE } from "../pagination";

export function usePagedCollection<T>(
  scope: string,
  path: string,
  filters: Record<string, string | number> = {},
  enabled = true,
  refetchInterval?: number,
  refetchOnMount?: boolean | "always",
) {
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: [scope, path, filters, offset],
    queryFn: ({ signal }) =>
      request<T[]>("GET", path, {
        signal,
        query: { ...filters, offset, limit: PAGE_SIZE },
      }),
    enabled,
    refetchInterval,
    ...(refetchOnMount !== undefined && { refetchOnMount }),
  });
  return { ...query, offset, setOffset };
}
