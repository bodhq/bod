import type { z } from "zod";

import { requireValue } from "../records/require-value";
import { PAGE_SIZE } from "../ui/navigation/page-size";

export { PAGE_SIZE };

/** For complete lists, fetch the largest page accepted by this endpoint. */
export function maxPageSize(query: { shape: { limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>> } }) {
  const size = requireValue(query.shape.limit.unwrap().unwrap().maxValue);
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError("Invalid page size");
  return size;
}

/** Complete a collection in stable page order; batching is optional for large directories. */
export async function collectPages<T>(
  load: (offset: number, limit: number) => Promise<T[]>,
  signal?: AbortSignal,
  { pageSize = PAGE_SIZE, batchSize = 1 }: { pageSize?: number; batchSize?: number } = {},
) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize * batchSize) {
    signal?.throwIfAborted();
    const pages = await Promise.all(
      Array.from({ length: batchSize }, (_, index) => load(offset + index * pageSize, pageSize)),
    );
    for (const page of pages) {
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  }
}
