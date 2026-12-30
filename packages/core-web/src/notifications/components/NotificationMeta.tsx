import type { NotificationRead } from "@bod/api-client";

import { timeLabel } from "../../time/school";
import { ValueGroup } from "../../ui/layout/ValueText";

export function NotificationMeta({ item, group }: { group?: string; item: NotificationRead }) {
  return (
    <ValueGroup className="text-sm">
      {group && <span>{group}</span>}
      <time dateTime={item.created_at}>{timeLabel(item.created_at)}</time>
    </ValueGroup>
  );
}
