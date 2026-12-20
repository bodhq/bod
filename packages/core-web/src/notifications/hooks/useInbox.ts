import type { NotificationRead } from "@bod/api-client";
import type { NotificationPresentation } from "../presentation";

import { useQuery } from "@tanstack/react-query";

import { useDomainCommand } from "../../api/hooks/useDomainCommand";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { notificationsApi } from "../api";

type InboxOptions = { enabled: boolean; preview?: boolean; unread?: boolean; before?: number };

export function useInbox({ enabled, preview, unread = false, before }: InboxOptions) {
  const { t } = useTranslation();
  const presentation = useExtension<NotificationPresentation>("notifications.presentation");
  const read = useDomainCommand("notifications");
  const inbox = useQuery({
    queryKey: ["notifications", "inbox", unread, before],
    queryFn: ({ signal }) => notificationsApi.inbox(before, unread, signal),
    enabled,
    // prvni stranku obnovuje zvonek, ostatni stranky jen otevrena schranka
    refetchInterval: preview || unread || before != null ? 60000 : false,
  });
  const sequence = inbox.data?.items[0]?.sequence;
  const count = inbox.data?.unread_count ?? 0;
  const canMarkAll = !!count && sequence != null && !read.isPending && !inbox.isFetching;

  function markAll() {
    if (canMarkAll)
      read.mutate({ path: "/api/v1/notifications/read", body: { through_sequence: sequence } });
  }
  function markRead(item: NotificationRead) {
    if (!item.read_at) read.mutate({ path: `/api/v1/notifications/${item.id}/read`, body: {} });
  }
  function href(item: NotificationRead) {
    return presentation?.href(item.source_type, item.source_id, item.parameters, item.event_type);
  }
  function title(item: NotificationRead) {
    return presentation?.title(item.event_type) ?? t("notifications.generic");
  }
  return { inbox, read, count, canMarkAll, markAll, markRead, href, title, presentation };
}
