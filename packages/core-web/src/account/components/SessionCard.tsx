import type { ContentValue } from "../../ui/feedback/AsyncContent";
import type { useSecuritySettings } from "../hooks/useSecuritySettings";

import { Globe, Monitor, Smartphone, Trash2 } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { DateBadge } from "../../time/DateBadge";
import { Button } from "../../ui/actions/Button";
import { Badge, BadgeGroup } from "../../ui/feedback/Badge";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Panel } from "../../ui/layout/Panel";

type Session = NonNullable<ReturnType<typeof useSecuritySettings>["sessions"]>[number];

export function SessionCard({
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
    <Panel as="li" padded={false} className="session-card">
      <div className="flex min-w-0 items-center gap-3 overflow-hidden sm:w-auto">
        <div className="session-device-icon">
          {session ? <Icon className="w-5 h-5" /> : <Skeleton />}
        </div>
        <div className="flex flex-col overflow-hidden gap-1">
          <h3 className="font-semibold" title={session?.user_agent ?? undefined}>
            {session?.deviceName ?? <Skeleton />}
          </h3>
          <BadgeGroup>
            {session ? (
              <>
                {session.id === currentId && (
                  <Badge kind="status" tone="info" className="session-current">
                    {t("security.currentDevice")}
                  </Badge>
                )}
                <Badge>{session.ip_address || t("security.unknownIp")}</Badge>
                <DateBadge value={session.last_seen_at} label={t("security.lastActive")} />
              </>
            ) : (
              <>
                <Skeleton variant="badge" />
                <Skeleton variant="badge" />
              </>
            )}
          </BadgeGroup>
        </div>
      </div>
      {session ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onRevoke(session.id)}
          tone="danger"
          aria-label={t("security.signOutDevice", { device: session.deviceName })}
          disabled={pending}
          className="shrink-0 self-start sm:self-auto"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("security.signOut")}
        </Button>
      ) : (
        <Skeleton variant="control" />
      )}
    </Panel>
  );
}
