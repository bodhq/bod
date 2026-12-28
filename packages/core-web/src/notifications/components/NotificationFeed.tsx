import type { useInbox } from "../hooks/useInbox";

import { Bell, Check, CheckCheck } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { dateLabel, schoolDay } from "../../time/school";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Stack } from "../../ui/layout/Flow";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ForwardIndicator } from "../../ui/navigation/ForwardIndicator";
import { Link } from "../../ui/navigation/Link";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import "./inbox.css";
import { NotificationMeta } from "./NotificationMeta";

type Inbox = ReturnType<typeof useInbox>;

export function InboxPending() {
  return (
    <ul className="ui-flat-list" aria-busy="true">
      {[0, 1, 2].map((key) => (
        <RecordRow key={key} pending />
      ))}
    </ul>
  );
}

export function MarkInboxRead({ model }: { model: Inbox }) {
  const { t } = useTranslation();
  return (
    <NavigationButton
      title={t("notifications.markAllRead")}
      aria-label={t("notifications.markAllRead")}
      disabled={!model.canMarkAll}
      onClick={model.markAll}
    >
      <CheckCheck size={18} aria-hidden="true" />
    </NavigationButton>
  );
}

// nahled i schranka sdileji poradi serveru a skolu jako casovou zonu
export function NotificationFeed({
  model,
  close,
  empty,
}: {
  model: Inbox;
  close?: () => void;
  empty: string;
}) {
  const { t } = useTranslation();
  const { inbox, read, markRead, href, title } = model;
  if (inbox.isPending) return <InboxPending />;
  if (inbox.isError) return <ErrorState error={inbox.error} onRetry={inbox.refetch} />;
  if (!inbox.data.items.length) return <EmptyState title={empty} icon={<Bell size={24} />} />;
  const items = close ? inbox.data.items.slice(0, 5) : inbox.data.items;
  return (
    <Stack spacing="related">
      <ul className="ui-plain-list inbox-feed">
        {items.map((item, index) => {
          const link = href(item);
          const name = title(item);
          const previous = items[index - 1];
          const day = schoolDay(item.created_at);
          const body = (
            <>
              <span className="inbox-copy">
                <strong>{name}</strong>
                <NotificationMeta item={item} grouped={!close} />
              </span>
              {link && <ForwardIndicator />}
            </>
          );
          return (
            <li key={item.id}>
              {!close && (!previous || schoolDay(previous.created_at) !== day) && (
                <h3 className="ui-eyebrow">{dateLabel(day)}</h3>
              )}
              <div className="inbox-entry" data-unread={!item.read_at || undefined}>
                {link ? (
                  <Link
                    className="inbox-target"
                    href={link}
                    onClick={() => {
                      markRead(item);
                      close?.();
                    }}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="inbox-target">{body}</div>
                )}
                {!item.read_at && (
                  <NavigationButton
                    aria-label={t("notifications.markNamed", { name })}
                    title={t("notifications.markRead")}
                    disabled={read.isPending}
                    onClick={() => markRead(item)}
                  >
                    <Check size={18} aria-hidden="true" />
                  </NavigationButton>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {read.isError && <ErrorState error={read.error} />}
    </Stack>
  );
}
