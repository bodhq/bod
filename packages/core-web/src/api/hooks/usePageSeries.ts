import type { QueryKey, UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import type { LoadMoreProps } from "../../ui/navigation/LoadMore";

import { hashKey, useQueries } from "@tanstack/react-query";
import { useState } from "react";

import { PAGE_SIZE } from "../pagination";

interface Series<T> {
  size: number;
  initialPages?: number;
  revision?: (page: T) => string | number;
  count: (page: T) => number;
  total?: (page: T) => number | null | undefined;
  merge: (pages: [T, ...T[]]) => T;
}

// kazda davka ma vlastni klic, zruseni i obnovu pri zapisu do stejne evidence
export function usePageSeries<T, K extends QueryKey = QueryKey>(
  page: (offset: number) => UseQueryOptions<T, Error, T, K>,
  series: Series<T>,
) {
  const { size, initialPages = 1 } = series;
  const first = page(0);
  const scope = hashKey(first.queryKey);
  const [range, setRange] = useState({ scope, length: initialPages });
  const length = scope === range.scope ? range.length : 1;
  if (scope !== range.scope) setRange({ scope, length });
  return useQueries({
    queries: Array.from({ length }, (_, i) => (i ? page(i * size) : first)),
    combine: (results) => summarize<T>(results, series, (length) => setRange({ scope, length })),
  });
}

function summarize<T>(
  queries: UseQueryResult<T, Error>[],
  { size, count, total, merge, revision }: Series<T>,
  extend: (length: number) => void,
) {
  const head = queries[0];
  if (!head) throw new RangeError("Empty query series");
  const pages: T[] = [];
  let inconsistent = false;
  let more = false;
  let loaded = 0;
  let next: UseQueryResult<T, Error> | undefined;
  for (const result of queries) {
    if (result.data === undefined) {
      next = result;
      break;
    }
    const data = result.data;
    // ruzne verze nahledu nesmime nabidnout ke spolecnemu potvrzeni
    if (revision && head.data !== undefined && revision(data) !== revision(head.data)) {
      inconsistent = true;
      break;
    }
    pages.push(data);
    const rows = count(data);
    loaded += rows;
    const limit = total?.(data);
    more = rows >= size && (limit == null || loaded < limit);
    if (!more) break;
  }
  const continuation: LoadMoreProps = {
    hasMore: more,
    loaded,
    pending:
      !!next?.isPending ||
      !!next?.isFetching ||
      (!!revision && queries.some((result) => result.isFetching)),
    failed: inconsistent || !!next?.isError,
    changed: inconsistent,
    onLoad() {
      if (inconsistent) {
        for (const result of queries) void result.refetch({ cancelRefetch: false });
      } else if (next) {
        if (next.isError) void next.refetch();
      } else if (more) {
        extend(pages.length + 1);
      }
    },
  };
  if (head.data === undefined || pages.length <= 1) return { ...head, continuation };
  return { ...head, data: merge([head.data, ...pages.slice(1)]), continuation };
}

export function usePagedRows<T, K extends QueryKey = QueryKey>(
  page: (offset: number) => UseQueryOptions<T[], Error, T[], K>,
  size = PAGE_SIZE,
  initialPages = 1,
) {
  return usePageSeries(page, {
    size,
    initialPages,
    count: (rows) => rows.length,
    merge: (pages) => pages.flat(),
  });
}
