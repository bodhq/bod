import type { NotificationRead } from "@bod/api-client";

import { Mail } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { ValueGroup, ValueText } from "../../ui/layout/ValueText";

export function NotificationMeta({ item }: { item: NotificationRead }) {
  const { t } = useTranslation();
  return (
    <ValueGroup className="text-sm">
      <DateText value={item.created_at} includeTime />
      {!item.read_at && (
        <ValueText tone="info" emphasis icon={<Mail />}>
          {t("notifications.unread")}
        </ValueText>
      )}
    </ValueGroup>
  );
}
