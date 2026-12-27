import type { ConversationView } from "@bod/api-client";

import {
  Button,
  CreateButton,
  EmptyState,
  ErrorState,
  MasterDetail,
  NavigationButton,
  Panel,
  Skeleton,
  useAuthStore,
  usePageCommands,
  useQueryValue,
  useTranslation,
  WorkspaceDocument,
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { MessagesSquare, Search, SquarePen } from "lucide-react";
import { useState } from "react";

import { useConversation, useConversationsById } from "../../conversations/api";
import { ConversationDetail } from "../../conversations/components/ConversationDetail";
import { ConversationDirectory } from "../../conversations/components/ConversationDirectory";
import { ConversationForm } from "../../conversations/components/ConversationForms";
import { ChatSession, useChatSession } from "../../messages/components/ChatSession";
import { MessageFinder } from "../../messages/components/MessageFinder";
import { draftKey, Outbox } from "../../messages/components/Outbox";
import { SavedMessages } from "../../messages/components/SavedMessages";
import { useMessageNavigation } from "../../messages/hooks/useMessageNavigation";
import { CommunicationUpdates } from "../../realtime/components/CommunicationUpdates";
import { useChannelDirectory } from "../../teams/api";
import { ChannelForm, TeamForm } from "../../teams/components/TeamForm";
import { TeamSidebar } from "../../teams/components/TeamSidebar";
import { TeamWorkspace } from "../../teams/views/TeamWorkspace";
import {
  CommunicationLayout,
  CommunicationPlaceholder,
  ConversationSkeleton,
} from "./CommunicationLoadingView";

export function CommunicationView() {
  const version = useAuthStore((state) => state.sessionVersion);
  return (
    <ChatSession key={version}>
      <Outbox>
        <CommunicationLayout>
          <CommunicationUpdates fallback={<CommunicationPlaceholder />}>
            <CommunicationWorkspace />
          </CommunicationUpdates>
        </CommunicationLayout>
      </Outbox>
    </ChatSession>
  );
}

function CommunicationWorkspace() {
  const { t } = useTranslation("communication");
  const [paneValue, setPane] = useQueryValue("pane", "chats");
  const pane = paneValue === "teams" ? "teams" : "chats";
  const [searchScope, setSearchScope] = useQueryValue("search");
  const session = useChatSession();
  const [submittedTerm, setSubmittedTerm] = useState("");
  function searchMessages(term = "") {
    session.lastResult = undefined;
    setSubmittedTerm(term);
    setSearchScope("all");
  }
  const [teamId, setTeam] = useQueryValue("team");
  const [focusMessage, setFocusMessage] = useQueryValue("message");
  const directory = useChannelDirectory();
  const [teamSection] = useQueryValue("teamView");
  const activity = useConversationsById(
    pane === "teams" ? Array.from(directory.channels.keys()).sort() : [],
  );
  const client = useQueryClient();
  const [selected, select] = useQueryValue("conversation");
  const saved = paneValue === "saved" && !selected && !searchScope;
  function showSaved() {
    session.lastResult = undefined;
    setPane(saved ? "chats" : "saved", {
      conversation: "",
      message: "",
      thread: "",
      search: "",
      teamView: "",
      team: "",
      panel: "",
    });
  }
  const openConversation = (id: string, message = "") =>
    select(id, { message, thread: "", search: "", pane, panel: "", teamView: "" });
  const acceptConversation = (record: ConversationView) => {
    session.composeFor = record.id;
    client.setQueryData(["communication", "conversation", record.id], record);
    openConversation(record.id);
  };
  const openTeam = (id: string, conversation = "", section = "") =>
    setTeam(id, {
      conversation,
      message: "",
      thread: "",
      search: "",
      panel: "",
      teamView: section,
    });
  const { openMessage } = useMessageNavigation(directory.channels);
  usePageCommands([
    {
      id: "new-chat",
      title: t("newConversation"),
      run: () =>
        select("new", {
          pane: "chats",
          team: "",
          teamView: "",
          thread: "",
          message: "",
          panel: "",
          search: "",
        }),
    },
    { id: "saved-messages", title: t("savedMessages"), run: showSaved },
    { id: "find-messages", title: t("searchMessages"), run: () => searchMessages() },
  ]);
  const detail = useConversation(
    selected,
    !!selected && selected !== "new" && selected !== "new-channel",
  );
  const conversation = detail.data;
  if (pane === "teams" && teamId === "new" && !(searchScope && !conversation))
    return (
      <WorkspaceDocument>
        <TeamForm
          onClose={() => openTeam("")}
          onCreated={(team) =>
            setTeam(team.id, { conversation: "new-channel", message: "", thread: "" })
          }
        />
      </WorkspaceDocument>
    );
  if (
    pane === "teams" &&
    !selected &&
    !searchScope &&
    !teamId &&
    !teamSection &&
    directory.teams.isSuccess &&
    !directory.teams.data.length
  )
    return (
      <WorkspaceDocument>
        <EmptyState
          title={t("noTeams")}
          action={<CreateButton onClick={() => openTeam("new")}>{t("newTeam")}</CreateButton>}
        />
      </WorkspaceDocument>
    );
  return (
    <MasterDetail
      variant="workspace"
      fill
      active={saved || !!selected || !!searchScope || (pane === "teams" && !!teamSection)}
      navigation={
        pane === "teams" ? (
          <TeamSidebar
            directory={directory}
            activity={new Map(activity.data?.map((item) => [item.id, item]))}
            onSearch={searchMessages}
            teamId={teamId}
            section={teamSection}
            selected={selected}
            navigate={openTeam}
          />
        ) : (
          <ConversationDirectory
            onResume={(conversation, thread) => {
              session.composeFor = draftKey(conversation, thread);
              select(conversation, {
                message: "",
                thread,
                panel: thread ? "thread" : "",
                search: "",
                pane: "chats",
                team: "",
                teamView: "",
              });
            }}
            onNotice={openMessage}
            saved={saved}
            onSaved={showSaved}
            selected={selected}
            channels={directory.channels}
            onOpen={(item) => {
              client.setQueryData(["communication", "conversation", item.id], item);
              openConversation(item.id);
            }}
            onCreate={() => openConversation("new")}
            onSearch={searchMessages}
          />
        )
      }
    >
      {saved ? (
        <SavedMessages onClose={showSaved} onOpen={openMessage} />
      ) : searchScope && !conversation ? (
        <MessageFinder
          key={`${searchScope}:${submittedTerm}`}
          initialQuery={searchScope === "all" ? submittedTerm : ""}
          scope={searchScope}
          onClose={() => setSearchScope("")}
          onOpen={openMessage}
        />
      ) : pane === "teams" && selected === "new-channel" && teamId ? (
        <WorkspaceDocument>
          <ChannelForm
            key={teamId}
            teamId={teamId}
            onClose={() => openTeam(teamId, "", teamSection)}
            onCreated={(channel, configure) =>
              configure
                ? openTeam(teamId, "", channel.id)
                : openTeam(teamId, channel.conversation_id)
            }
          />
        </WorkspaceDocument>
      ) : pane === "teams" && !selected ? (
        <TeamWorkspace
          section={teamSection}
          teamId={teamId}
          directory={directory}
          activity={activity.data ?? []}
          pending={activity.isLoading}
          error={activity.error}
          retry={() => void activity.refetch()}
          navigate={openTeam}
        />
      ) : selected === "new" ? (
        <ConversationForm onClose={() => openConversation("")} onCreated={acceptConversation} />
      ) : conversation?.kind === "group" && directory.error ? (
        <ErrorState error={directory.error} onRetry={directory.retry} />
      ) : conversation?.kind === "group" && directory.pending ? (
        <Skeleton variant="block" />
      ) : conversation ? (
        <ConversationDetail
          key={conversation.id}
          conversation={conversation}
          searchScope={searchScope}
          initialQuery={searchScope === "all" ? submittedTerm : ""}
          onSearch={() => setSearchScope(conversation.id)}
          onOpenMessage={openMessage}
          channel={directory.channels.get(conversation.id)}
          focusMessageId={focusMessage}
          onClearFocus={() => setFocusMessage("")}
          onClose={() => openConversation("")}
        />
      ) : selected && detail.isPending ? (
        <ConversationSkeleton />
      ) : (
        <Panel surface="plain" className="communication-welcome">
          {selected ? (
            detail.isError ? (
              <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
            ) : (
              <EmptyState
                title={t("conversationUnavailable")}
                action={
                  <Button variant="secondary" onClick={() => openConversation("")}>
                    {t("backToConversations")}
                  </Button>
                }
              />
            )
          ) : (
            <EmptyState
              icon={<MessagesSquare />}
              title={t("chooseConversation")}
              description={t("chat.chooseHint")}
              action={
                <>
                  <NavigationButton size="default" onClick={() => openConversation("new")}>
                    <SquarePen /> {t("chat.friends")}
                  </NavigationButton>
                  <NavigationButton size="default" onClick={() => searchMessages()}>
                    <Search /> {t("searchMessages")}
                  </NavigationButton>
                </>
              }
            />
          )}
        </Panel>
      )}
    </MasterDetail>
  );
}
