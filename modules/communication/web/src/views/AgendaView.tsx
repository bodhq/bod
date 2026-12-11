import type { ConversationView } from "@bod/api-client";

import {
  AsyncList,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MasterDetail,
  ModuleLayout,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  searchText,
  useAuthUser,
  useQueryValue,
  useTranslation,
  useUnsavedChanges,
  ViewSwitcher,
} from "@bod/core";
import { Bookmark, MessagesSquare, Search, Users } from "lucide-react";
import { useState } from "react";

import { useConversation, useConversationDirectory, useConversations } from "../api";
import { MessageFileDrafts } from "../messages/MessageFileDrafts";
import { MessageFinder } from "../messages/MessageFinder";
import "../styles.css";
import { useChannels } from "../teams/api";
import { TeamForm } from "../teams/TeamForm";
import { TeamSidebar } from "../teams/TeamSidebar";
import { ConversationDetail } from "./ConversationDetail";
import { ConversationForm } from "./ConversationForms";
import { ConversationRow } from "./ConversationRow";

export function AgendaView() {
  return (
    <MessageFileDrafts>
      <CommunicationWorkspace />
    </MessageFileDrafts>
  );
}
function CommunicationWorkspace() {
  const { t } = useTranslation("communication");
  const [search, setSearch] = useState("");
  const list = useConversations(search);
  const [pane, setPane] = useQueryValue("pane", "chats");
  const [teamId, setTeam] = useQueryValue("team");
  const [focusMessage, setFocusMessage] = useQueryValue("message");
  const channels = useChannels(teamId);
  const directory = useConversationDirectory(list.data);
  const user = useAuthUser();
  const [created, setCreated] = useState<ConversationView | null>(null);
  const [selected, select] = useQueryValue("conversation");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  function titleFor(item: ConversationView) {
    return (
      item.display_title ||
      item.title ||
      item.participants
        ?.filter((person) => person.id !== user?.id)
        .map((person) => person.name)
        .join(", ") ||
      directory
        .get(item.id)
        ?.data?.filter((member) => member.user_id !== user?.id)
        .map((member) => member.name)
        .join(", ")
    );
  }
  const needle = searchText(search.trim());
  const filtered = list.data?.filter((item) => {
    const title = titleFor(item);
    return !needle || !title || searchText(title).includes(needle);
  });
  useUnsavedChanges(Object.values(drafts).some((body) => !!body.trim()));
  const known =
    list.data?.find((item) => item.id === selected) ??
    (created?.id === selected ? created : undefined);
  const detail = useConversation(
    selected,
    !!selected && selected !== "new" && !known && list.isSuccess,
  );
  const conversation = known ?? detail.data;
  return (
    <ModuleLayout
      title={t("pageTitle")}
      navigation={
        <ViewSwitcher
          label={t("pageTitle")}
          value={pane}
          onChange={(value) => setPane(value, { conversation: "", message: "" })}
          items={[
            { id: "chats", title: t("conversations"), icon: MessagesSquare },
            { id: "teams", title: t("teams"), icon: Users },
            { id: "saved", title: t("savedMessages"), icon: Bookmark },
            { id: "search", title: t("searchMessages"), icon: Search },
          ]}
        />
      }
    >
      <MasterDetail
        fill={selected !== "new" && teamId !== "new"}
        active={!!selected || teamId === "new"}
        navigation={
          pane === "teams" ? (
            <TeamSidebar
              teamId={teamId}
              selected={selected}
              onTeam={(id) => setTeam(id, { conversation: "" })}
              onCreate={() => setTeam("new", { conversation: "" })}
              onChannel={(channel) => select(channel.conversation_id, { message: "" })}
            />
          ) : pane === "saved" || pane === "search" ? (
            <MessageFinder
              saved={pane === "saved"}
              onOpen={(id, messageId) => select(id, { message: messageId })}
            />
          ) : (
            <Panel>
              <PanelHeader
                title={t("pageTitle")}
                actions={<Button onClick={() => select("new")}>{t("newConversation")}</Button>}
              />
              <Input
                label={t("findConversation")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  list.setOffset(0);
                }}
                type="search"
                description={t("searchScope")}
              />
              <div className="communication-conversations">
                <AsyncList
                  state={queryContent(list, () => filtered ?? [])}
                  onRetry={() => list.refetch()}
                  label={t("pageTitle")}
                  empty={
                    needle ? (
                      <EmptyState
                        title={t("noMatches")}
                        action={
                          <Button variant="secondary" onClick={() => setSearch("")}>
                            {t("clearSearch")}
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState title={t("empty")} />
                    )
                  }
                  getKey={(item) => item.id}
                  className="ui-plain-list"
                >
                  {(item) =>
                    item.status === "loading" ? (
                      <RecordRow pending />
                    ) : (
                      <ConversationRow
                        conversation={item.data}
                        selected={item.data.id === selected}
                        title={titleFor(item.data)}
                        pending={directory.get(item.data.id)?.isPending ?? false}
                        error={directory.get(item.data.id)?.error}
                        onRetry={() => void directory.get(item.data.id)?.refetch()}
                        onOpen={() => select(item.data.id)}
                      />
                    )
                  }
                </AsyncList>
              </div>
              <Pagination
                offset={list.offset}
                count={list.data?.length ?? 0}
                pending={list.isFetching}
                onChange={list.setOffset}
              />
            </Panel>
          )
        }
      >
        {pane === "teams" && teamId === "new" ? (
          <TeamForm
            onClose={() => setTeam("")}
            onCreated={(team) => setTeam(team.id, { conversation: "" })}
          />
        ) : selected === "new" ? (
          <ConversationForm
            onClose={() => select("")}
            onCreated={(record) => {
              setCreated(record);
              list.setOffset(0);
              select(record.id);
            }}
          />
        ) : conversation ? (
          <ConversationDetail
            key={conversation.id}
            conversation={conversation}
            channel={channels.data?.find((row) => row.conversation_id === conversation.id)}
            focusMessageId={focusMessage}
            onClearFocus={() => setFocusMessage("")}
            getThreadDraft={(rootId) => drafts[`${conversation.id}:${rootId}`] ?? ""}
            onThreadDraftChange={(rootId, value) =>
              setDrafts((previous) => ({ ...previous, [`${conversation.id}:${rootId}`]: value }))
            }
            draft={drafts[conversation.id] ?? ""}
            onDraftChange={(body) =>
              setDrafts((previous) => ({ ...previous, [conversation.id]: body }))
            }
            onClose={() => select("")}
          />
        ) : (
          <Panel>
            {selected ? (
              detail.isError ? (
                <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
              ) : !list.isSuccess || detail.isPending ? (
                <LoadingState layout="detail" />
              ) : (
                <EmptyState
                  title={t("conversationUnavailable")}
                  action={
                    <Button variant="secondary" onClick={() => select("")}>
                      {t("backToConversations")}
                    </Button>
                  }
                />
              )
            ) : (
              <EmptyState
                title={t("chooseConversation")}
                description={t("chooseConversationHint")}
              />
            )}
          </Panel>
        )}
      </MasterDetail>
    </ModuleLayout>
  );
}
