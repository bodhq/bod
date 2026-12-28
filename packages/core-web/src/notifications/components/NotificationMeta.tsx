import type { NotificationRead } from "@bod/api-client";

import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { timeLabel } from "../../time/school";
import { Badge } from "../../ui/feedback/Badge";
import { ValueGroup } from "../../ui/layout/ValueText";

export function NotificationMeta({ item, grouped }: { item: NotificationRead; grouped: boolean }) {
  const { t } = useTranslation();
  return (
    <ValueGroup className="text-sm">
      {grouped ? (
        <time dateTime={item.created_at}>{timeLabel(item.created_at)}</time>
      ) : (
        <DateText value={item.created_at} includeTime />
      )}
      {!item.read_at && (
        <Badge kind="status" tone="info">
          {t("notifications.unread")}
        </Badge>
      )}
    </ValueGroup>
  );
}
