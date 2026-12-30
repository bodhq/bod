import type { NotificationRead } from "@bod/api-client";

import { DateText } from "../../time/components/DateText";
import { timeLabel } from "../../time/school";
import { ValueGroup } from "../../ui/layout/ValueText";

export function NotificationMeta({
  item,
  grouped,
  group,
}: {
  group?: string;
  item: NotificationRead;
  grouped: boolean;
}) {
  return (
    <ValueGroup className="text-sm">
      {group && <span>{group}</span>}
      {grouped ? (
        <time dateTime={item.created_at}>{timeLabel(item.created_at)}</time>
      ) : (
        <DateText value={item.created_at} includeTime />
      )}
    </ValueGroup>
  );
}
