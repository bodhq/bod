import type { WorkItem } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useExtension } from "../../modules/extensions";
import { notificationsApi } from "../api";

// terminy patri uctu, nikoli diteti zvolenemu v prehledu
export function useWorkOverview(enabled = true) {
  const can = usePermissions();
  const presentation = useExtension("notifications.presentation");
  const work = useQuery({
    queryKey: ["notifications", "work"],
    queryFn: ({ signal }) => notificationsApi.work(signal),
    enabled: enabled && can("profile.self.read"),
  });
  const href = (item: WorkItem) =>
    presentation?.workHref?.(item) ?? presentation?.href(item.source_type, item.source_id);
  return { work, href };
}
