import type { ContentState } from "../ui/feedback/AsyncContent";

import { hashKey } from "@tanstack/react-query";

// kratky navrat ke stejnemu seznamu v ramci relace, nikdy k jinemu filtru
export const recentListOptions = { staleTime: 10_000, gcTime: 45_000 } as const;

type QueryContent<T> = {
  data: T | undefined;
  error: unknown;
  isError: boolean;
  isFetching: boolean;
};

export function queryContent<T>(query: QueryContent<T>): ContentState<T>;
export function queryContent<T, R>(query: QueryContent<T>, select: (data: T) => R): ContentState<R>;
export function queryContent<T, R = T>(
  query: QueryContent<T>,
  select?: (data: T) => R,
): ContentState<T | R> {
  if (query.data !== undefined)
    return {
      status: "ready",
      data: select ? select(query.data) : query.data,
      refreshing: query.isFetching,
      refreshError: query.isError ? query.error : undefined,
    };
  if (query.isError) return { status: "error", error: query.error };
  return { status: "loading" };
}

export function keepPreviousPage(scope: readonly unknown[]) {
  const scopeHash = hashKey(scope);
  return <T>(
    previousData: T | undefined,
    previousQuery: { queryKey: readonly unknown[] } | undefined,
  ): T | undefined =>
    previousQuery && hashKey(previousQuery.queryKey.slice(0, -1)) === scopeHash
      ? previousData
      : undefined;
}
