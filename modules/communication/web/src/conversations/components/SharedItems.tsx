import type { ChannelWork, SharedItem } from "@bod/api-client";

import {
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationLink,
  observeScrollEdges,
  Select,
  SelectionButton,
  SelectionList,
  Stack,
  Tooltip,
  useAuthUser,
  useExtension,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, File, Image, Link2, NotebookTabs } from "lucide-react";
import { useState } from "react";

import { sharedQueryLimit } from "../../messages/limits";
import { channelWork, useSharedItems } from "../../messages/queries";

export function SharedItems({
  id,
  open,
  selected,
}: {
  id: string;
  open: (id: string) => void;
  selected?: string;
}) {
  const { t } = useTranslation("communication");
  const [kind, choose] = useState<SharedItem["kind"] | "">("");
  const [text, setText] = useState("");
  const items = useSharedItems(id, kind, text.trim());
  const rows = items.data?.pages.flatMap((page) => page.items) ?? [];
  const icons = { image: Image, file: File, reference: NotebookTabs, link: Link2 };
  return (
    <div ref={observeScrollEdges} className="communication-directory-body">
      <div className="ui-pane-filters">
        <Input
          type="search"
          maxLength={sharedQueryLimit}
          aria-label={t("shared.search")}
          placeholder={t("shared.search")}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Select
          aria-label={t("chat.sharedFiles")}
          value={kind}
          onValueChange={(value) => choose(value as SharedItem["kind"] | "")}
        >
          <option value="">{t("chat.all")}</option>
          {(["image", "file", "link", "reference"] as const).map((value) => (
            <option key={value} value={value}>
              {t(`shared.${value}` as const)}
            </option>
          ))}
        </Select>
      </div>
      {items.isError && !items.isFetchNextPageError ? (
        <ErrorState error={items.error} onRetry={items.refetch} />
      ) : items.isPending ? (
        <LoadingState layout="list" />
      ) : !rows.length ? (
        <EmptyState title={t("shared.empty")} />
      ) : (
        <SelectionList>
          {rows.map((item) => {
            const Icon = icons[item.kind];
            const label =
              item.attachment?.card?.display_title ||
              item.filename ||
              item.url ||
              t(`shared.${item.kind}` as const);
            return (
              <li key={[item.message_id, item.attachment?.id ?? item.url].join(":")}>
                <SelectionButton
                  variant="list"
                  selected={selected === item.message_id}
                  onClick={() => open(item.message_id)}
                >
                  <Icon size={17} />
                  <span className="communication-conversation-copy">
                    <span className="communication-conversation-heading">
                      <Tooltip label={label}>
                        <strong>{label}</strong>
                      </Tooltip>
                    </span>
                    <DateText value={item.created_at} includeTime />
                  </span>
                  <ArrowUpRight size={15} />
                </SelectionButton>
              </li>
            );
          })}
        </SelectionList>
      )}
      <LoadMore
        loaded={items.data?.pages.length ?? 0}
        hasMore={items.hasNextPage}
        failed={items.isFetchNextPageError}
        pending={items.isFetching}
        onLoad={() => void items.fetchNextPage({ cancelRefetch: false })}
      />
    </div>
  );
}

export function ChannelTasks({ id }: { id: string }) {
  const { t } = useTranslation("communication");
  const work = useQuery(channelWork(id));
  return (
    <div ref={observeScrollEdges} className="communication-directory-body">
      {work.isPending ? (
        <LoadingState layout="list" />
      ) : work.isError ? (
        <ErrorState error={work.error} onRetry={work.refetch} />
      ) : !work.data.length ? (
        <EmptyState title={t("shared.noWork")} />
      ) : (
        <ul className="ui-plain-list ui-stack">
          {work.data.map((row) => (
            <li key={[row.source_type, row.source_id, row.live_session_id].join(":")}>
              <WorkLink item={row} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WorkLink({ item }: { item: ChannelWork }) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const resolve = useExtension(`records.link.${item.source_type}`);
  const target = resolve?.(item.source_id, user?.active_context ?? user?.active_role);
  const href =
    item.live_session_id && target?.startsWith("/app/assignments")
      ? `/app/assignments?assignmentArea=live&liveSession=${encodeURIComponent(item.live_session_id)}`
      : target;
  return (
    <Stack>
      <strong>{item.display_title}</strong>
      {item.context?.due_at && <DateText value={item.context.due_at} includeTime />}
      {href?.startsWith("/app/") && (
        <NavigationLink href={href}>
          {t(
            item.action === "join"
              ? "shared.join"
              : item.action === "continue"
                ? "shared.continue"
                : "shared.open",
          )}
        </NavigationLink>
      )}
    </Stack>
  );
}
