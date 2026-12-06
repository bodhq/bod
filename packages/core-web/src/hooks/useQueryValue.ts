import { useCallback } from "react";

import { useRouter, useSearchParams } from "../routing";

/** Screen navigation stays shareable and follows Back/Forward history. */
export function useQueryValue(key: string, fallback = "") {
  const params = useSearchParams();
  const router = useRouter();
  const setValue = useCallback(
    (value: string, related: Record<string, string> = {}, options: { replace?: boolean } = {}) => {
      const url = new URL(window.location.href);
      const previous = url.search;
      for (const [name, entry] of Object.entries({ ...related, [key]: value })) {
        if (entry) url.searchParams.set(name, entry);
        else url.searchParams.delete(name);
      }
      if (url.search !== previous)
        router[options.replace ? "replace" : "push"](`${url.pathname}${url.search}${url.hash}`, {
          scroll: false,
        });
    },
    [key, router],
  );
  return [params.get(key) ?? fallback, setValue] as const;
}
