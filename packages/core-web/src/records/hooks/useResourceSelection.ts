import { useCallback, useEffect } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { usePathname, useRouter, useSearchParams } from "../../routing";
import { useRecordCatalog } from "../catalog";

export function useResourceSelection({
  module,
  resourceIds,
  aliases = {},
  canonicalize = true,
}: {
  module: string;
  resourceIds?: readonly string[];
  aliases?: Record<string, string>;
  canonicalize?: boolean;
}) {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const available = resources.filter(
    (resource) =>
      resource.module === module &&
      can(resource.permission) &&
      (!resourceIds || resourceIds.includes(resource.id)),
  );
  if (resourceIds) available.sort((a, b) => resourceIds.indexOf(a.id) - resourceIds.indexOf(b.id));

  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const search = params.toString();
  const requested = params.get("evidence") ?? "";
  const selected = aliases[requested] ?? requested;
  const resource = available.find((item) => item.id === selected) ?? available[0];
  const activeId = resource?.id;
  const resourceHref = useCallback(
    (id: string, related: Record<string, string> = {}) => {
      const query = new URLSearchParams(search);
      query.set("evidence", id);
      query.delete("record");
      query.delete("section");
      for (const [key, value] of Object.entries(related)) {
        if (value) query.set(key, value);
        else query.delete(key);
      }
      return `${pathname}?${query}`;
    },
    [pathname, search],
  );

  useEffect(() => {
    if (!canonicalize || !activeId || requested === activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("evidence", activeId);
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [activeId, canonicalize, requested, router]);

  return { available, resource, resourceHref };
}
