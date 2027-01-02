import type { ConversationView } from "@bod/api-client";

import {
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
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { MessagesSquare, Users } from "lucide-react";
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
  const [requestedTeam, setTeam] = useQueryValue("team");
  const [focusMessage, setFocusMessage] = useQueryValue("message");
  const directory = useChannelDirectory();
  const [teamSection] = useQueryValue("teamView");
  const activity = useConversationsById(
    pane === "teams" ? Array.from(directory.channels.keys()).sort() : [],
    "channels",
  );
  const client = useQueryClient();
  const [requestedChat, select] = useQueryValue("conversation");
  const [creation, create] = useQueryValue("create");
  const [target] = useQueryValue("channelTeam");
  const [settingsTeam] = useQueryValue("settingsTeam");
  const teamId = requestedTeam === "new" ? "" : requestedTeam;
  const selected = ["new", "new-channel"].includes(requestedChat) ? "" : requestedChat;
  const channelTeam = target || teamId;
  const closeCreation = () => create("", { channelTeam: "", team: teamId, conversation: selected });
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
    select(record.id, {
      create: "",
      panel: "",
      message: "",
      thread: "",
      search: "",
      teamView: "",
      team: "",
      pane: "chats",
    });
  };
  const openTeam = (id: string, conversation = "", section = "") => {
    if (id === "new") return create("team");
    if (conversation === "new-channel") return create("channel", { channelTeam: id });
    if (section && !creation && requestedChat !== "new-channel")
      return setTeam(teamId, { teamView: section, settingsTeam: id });
    setTeam(id, {
      create: "",
      channelTeam: "",
      conversation,
      message: "",
      thread: "",
      search: "",
      panel: "",
      teamView: section,
      settingsTeam: "",
    });
  };
  const { openMessage } = useMessageNavigation(directory.channels);
  usePageCommands([
    {
      id: "new-chat",
      title: t("newConversation"),
      run: () => create("chat"),
    },
    { id: "saved-messages", title: t("savedMessages"), run: showSaved },
    { id: "find-messages", title: t("searchMessages"), run: () => searchMessages() },
  ]);
  const detail = useConversation(selected, !!selected);
  const conversation = detail.isError ? undefined : detail.data;
  const embedded = conversation?.channel;
  const listed = directory.channels.get(selected);
  const unavailable =
    listed?.can_read === false ||
    (embedded && (listed?.id !== embedded.channel_id || listed.team_id !== embedded.team_id));
  // The directory and conversation refresh independently. Honor restrictions from either.
  const channel =
    listed && embedded
      ? {
          ...listed,
          can_write:
            !!listed.can_write && embedded.can_write && !embedded.archived && !listed.archived_at,
          can_pin: !!listed.can_pin && embedded.can_pin,
          can_manage: !!listed.can_manage && embedded.can_manage,
          can_moderate: !!listed.can_moderate && embedded.can_moderate,
        }
      : listed;
  const empty =
    pane === "teams" &&
    !selected &&
    !searchScope &&
    !teamId &&
    !teamSection &&
    directory.teams.isSuccess &&
    !directory.teams.data.length;
  return (
    <>
      {empty ? (
        <div className="communication-team-start">
          <section className="communication-home">
            <Users aria-hidden="true" size={36} />
            <h2>{t("teams")}</h2>
            <p>{t("noTeams")}</p>
            <CreateButton onClick={() => openTeam("new")}>{t("newTeam")}</CreateButton>
          </section>
        </div>
      ) : (
        <MasterDetail
          variant="workspace"
          fill
          active={saved || !!selected || !!searchScope}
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
                onThread={(conversation, thread) => {
                  const channel = directory.channels.get(conversation);
                  select(conversation, {
                    message: thread,
                    thread,
                    panel: "thread",
                    search: "",
                    pane: channel ? "teams" : "chats",
                    team: channel?.team_id ?? "",
                    teamView: "",
                  });
                }}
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
                selected={selected}
                channels={directory.channels}
                onOpen={(item) => {
                  client.setQueryData(["communication", "conversation", item.id], item);
                  openConversation(item.id);
                }}
                onCreate={() => create("chat")}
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
          ) : pane === "teams" && !selected ? (
            <TeamWorkspace
              section=""
              teamId={teamId}
              directory={directory}
              activity={activity.data ?? []}
              pending={activity.isLoading}
              error={activity.error}
              retry={() => void activity.refetch()}
              navigate={openTeam}
            />
          ) : !selected ? (
            <Panel scrollable surface="plain" className="communication-welcome">
              <section className="communication-home">
                <MessagesSquare aria-hidden="true" size={36} />
                <h2>{t("chat.startTitle")}</h2>
                <p>{t("chat.startHint")}</p>
                <CreateButton variant="secondary" onClick={() => create("chat")}>
                  {t("newConversation")}
                </CreateButton>
              </section>
            </Panel>
          ) : conversation?.kind === "group" && directory.error ? (
            <ErrorState error={directory.error} onRetry={directory.retry} />
          ) : conversation?.kind === "group" && directory.pending ? (
            <Skeleton variant="block" />
          ) : conversation && !unavailable ? (
            <ConversationDetail
              key={conversation.id}
              conversation={conversation}
              searchScope={searchScope}
              initialQuery={searchScope === "all" ? submittedTerm : ""}
              onSearch={() => setSearchScope(conversation.id)}
              onOpenMessage={openMessage}
              channel={channel}
              focusMessageId={focusMessage}
              onClearFocus={() => setFocusMessage("")}
              onClose={() => openConversation("")}
            />
          ) : selected && detail.isPending ? (
            <ConversationSkeleton />
          ) : (
            <Panel scrollable surface="plain" className="communication-welcome">
              {detail.isError ? (
                <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
              ) : (
                <EmptyState
                  title={t("conversationUnavailable")}
                  action={
                    <NavigationButton size="default" onClick={() => openConversation("")}>
                      {t("backToConversations")}
                    </NavigationButton>
                  }
                />
              )}
            </Panel>
          )}
        </MasterDetail>
      )}
      {pane === "teams" && teamSection && (
        <TeamWorkspace
          section={teamSection}
          teamId={settingsTeam || teamId}
          directory={directory}
          activity={activity.data ?? []}
          pending={activity.isLoading}
          error={activity.error}
          retry={() => void activity.refetch()}
          navigate={(id, chat, section) =>
            chat || section
              ? openTeam(id, chat, section)
              : setTeam(teamId, { teamView: "", settingsTeam: "" })
          }
        />
      )}
      {pane === "teams" && (creation === "team" || requestedTeam === "new") && (
        <TeamForm
          onClose={closeCreation}
          onCreated={(team) =>
            setTeam(team.id, {
              teamView: "",
              conversation: "",
              create: "channel",
              channelTeam: team.id,
              search: "",
              thread: "",
              message: "",
              panel: "",
            })
          }
        />
      )}
      {pane === "teams" &&
        channelTeam &&
        (creation === "channel" || requestedChat === "new-channel") && (
          <ChannelForm
            key={channelTeam}
            teamId={channelTeam}
            onClose={closeCreation}
            onCreated={(channel, configure) =>
              configure
                ? openTeam(channelTeam, "", channel.id)
                : openTeam(channelTeam, channel.conversation_id)
            }
          />
        )}
      {(creation === "chat" || requestedChat === "new") && (
        <ConversationForm onClose={closeCreation} onCreated={acceptConversation} />
      )}
    </>
  );
}
