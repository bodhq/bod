import { request } from "../../records/api";
import { PAGE_SIZE } from "../pagination";
import { usePagedRows } from "./usePageSeries";

export function useCollectionSeries<T>(
  scope: string,
  path: string,
  filters: Record<string, string | number> = {},
  enabled = true,
  refetchInterval?: number,
  refetchOnMount?: boolean | "always",
) {
  return usePagedRows((offset) => ({
    queryKey: [scope, path, filters, offset],
    queryFn: ({ signal }) =>
      request<T[]>("GET", path, {
        signal,
        query: { ...filters, offset, limit: PAGE_SIZE },
      }),
    enabled,
    refetchInterval,
    ...(refetchOnMount !== undefined && { refetchOnMount }),
  }));
}
