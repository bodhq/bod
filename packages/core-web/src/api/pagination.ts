export const PAGE_SIZE = 50;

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
