import { pluginCatalogQuery, usePageReturn } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useModuleCatalog(enabled: boolean) {
  const { data, isError, refetch } = useQuery({ ...pluginCatalogQuery, enabled });
  // Skola muze zmenit instalaci bez zmeny role nebo opravneni uctu.
  usePageReturn(enabled, () => {
    void refetch();
  });
  return { plugins: enabled && !isError ? data : undefined, isError };
}
