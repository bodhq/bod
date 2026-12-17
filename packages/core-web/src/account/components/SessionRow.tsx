import type { ContentValue } from "../../ui/feedback/AsyncContent";
import type { useSecuritySettings } from "../hooks/useSecuritySettings";

import { Globe, LogOut, Monitor, Smartphone } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { Badge } from "../../ui/feedback/Badge";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { DetailList } from "../../ui/layout/Detail";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueText } from "../../ui/layout/ValueText";

type Session = NonNullable<ReturnType<typeof useSecuritySettings>["sessions"]>[number];

export function SessionRow({
  value,
  currentId,
  onRevoke,
  pending,
}: {
  value: ContentValue<Session>;
  currentId: string | null | undefined;
  onRevoke: (id: string) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const session = value.status === "ready" ? value.data : null;
  const mobile = /mobile|android|iphone/i.test(session?.user_agent ?? "");
  const Icon = !session?.user_agent ? Globe : mobile ? Smartphone : Monitor;
  return (
    <RecordRow
      title={
        session ? (
          <ValueText icon={<Icon aria-hidden="true" />} title={session.user_agent ?? undefined}>
            {session.deviceName}
          </ValueText>
        ) : (
          <Skeleton />
        )
      }
      metadata={
        session?.id === currentId ? (
          <Badge kind="status" tone="info">
            {t("security.currentDevice")}
          </Badge>
        ) : undefined
      }
      actions={
        session ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onRevoke(session.id)}
            tone="danger"
            aria-label={t("security.signOutDevice", { device: session.deviceName })}
            disabled={pending}
          >
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
            {t("security.signOut")}
          </Button>
        ) : (
          <Skeleton variant="control" />
        )
      }
    >
      <DetailList
        layout="columns"
        items={[
          {
            key: "ip",
            label: t("security.ipAddress"),
            value: session ? session.ip_address || t("security.unknownIp") : <Skeleton />,
          },
          {
            key: "active",
            label: t("security.lastActive"),
            value: session ? <DateText value={session.last_seen_at} includeTime /> : <Skeleton />,
          },
        ]}
      />
    </RecordRow>
  );
}
