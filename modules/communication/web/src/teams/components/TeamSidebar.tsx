import type { ChannelRead, ConversationView, TeamRead } from "@bod/api-client";
import type { useChannelDirectory } from "../api";

import {
  ActionDropdown,
  Avatar,
  ClearFiltersButton,
  CreateButton,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MenuAction,
  NavigationButton,
  Panel,
  SelectionButton,
  Tooltip,
  useActiveNavigation,
  useTranslation,
} from "@bod/core";
import {
  Archive,
  ChevronDown,
  Hash,
  LockKeyhole,
  Megaphone,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Users,
} from "lucide-react";

import {
  ConversationPreview,
  ConversationTime,
} from "../../conversations/components/ConversationRow";
import { useTeamNavigation } from "../hooks/useTeamNavigation";

interface TeamNavigation {
  directory: ReturnType<typeof useChannelDirectory>;
  activity: Map<string, ConversationView>;
  teamId: string;
  selected: string;
  section: string;
  navigate: (team: string, conversation?: string, section?: string) => void;
  onSearch: (term: string) => void;
}

export function TeamSidebar({
  directory,
  activity,
  teamId,
  selected,
  section,
  navigate,
  onSearch,
}: TeamNavigation) {
  const { t } = useTranslation("communication");
  const { query, search, term, groups, current } = useTeamNavigation(directory, teamId, selected);
  const { teams } = directory;
  const container = useActiveNavigation<HTMLDivElement>(
    !directory.pending ? selected : undefined,
    ".communication-channel-row .ui-selection[aria-pressed=true]",
    "vertical",
  );
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <h2 className="sr-only">{t("teams")}</h2>
      <div className="communication-directory-body">
        <form
          className="communication-inbox-search"
          aria-label={t("teamSearch")}
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(query.trim());
          }}
        >
          <div className="communication-search-form">
            <Input
              data-pane-trigger=""
              enterKeyHint="search"
              type="search"
              aria-label={t("teamSearch")}
              placeholder={t("teamSearch")}
              value={query}
              onChange={(event) => search(event.target.value)}
            />
            <NavigationButton
              data-pane-trigger=""
              aria-label={t("newTeam")}
              title={t("newTeam")}
              aria-pressed={teamId === "new"}
              onClick={() => navigate("new")}
            >
              <Plus size={18} />
            </NavigationButton>
          </div>
          {term && (
            <NavigationButton
              size="default"
              data-pane-trigger=""
              onClick={() => onSearch(query.trim())}
            >
              <Search size={16} />
              {t("workspace.searchAll")}
            </NavigationButton>
          )}
        </form>
        <div className="communication-conversations" ref={container}>
          {directory.error && <ErrorState error={directory.error} onRetry={directory.retry} />}
          {teams.isPending ? (
            <LoadingState />
          ) : !groups.length && !directory.error ? (
            <EmptyState
              title={t(term ? "noMatches" : "noTeams")}
              action={
                term ? (
                  <ClearFiltersButton onClick={() => search("")}>
                    {t("clearSearch")}
                  </ClearFiltersButton>
                ) : (
                  <CreateButton onClick={() => navigate("new")}>{t("newTeam")}</CreateButton>
                )
              }
            />
          ) : (
            groups.map(({ team, channels, open, toggle, reveal }) => (
              <TeamGroup
                key={team.id}
                team={team}
                channels={channels}
                activity={activity}
                navigate={(id, conversation, section) => {
                  reveal();
                  navigate(id, conversation, section);
                }}
                selected={selected}
                section={current === team.id ? section : ""}
                loading={directory.pending}
                open={open}
                toggle={toggle}
              />
            ))
          )}
        </div>
      </div>
    </Panel>
  );
}

function TeamGroup({
  team,
  channels,
  activity,
  selected,
  section,
  navigate,
  open,
  toggle,
  loading,
}: Pick<TeamNavigation, "activity" | "selected" | "section" | "navigate"> & {
  team: TeamRead;
  channels: ChannelRead[];
  open: boolean;
  toggle: () => void;
  loading: boolean;
}) {
  const { t } = useTranslation("communication");

  const kind = t(
    team.archived_at ? "archivedTeam" : team.kind === "teaching" ? "teachingTeam" : "projectTeam",
  );
  const menu = t("teamActionsFor", { name: team.name });
  const members = t("teamPeopleFor", { name: team.name });
  const settings = t("teamSettingsFor", { name: team.name });
  const canEdit = team.can_manage && !team.archived_at;
  const unreadTotal = open
    ? 0
    : channels.reduce(
        (total, channel) => total + (activity.get(channel.conversation_id)?.unread_count ?? 0),
        0,
      );
  return (
    <section className="communication-chat-group communication-team" aria-label={team.name}>
      <div className="communication-channel-heading">
        <NavigationButton
          size="default"
          aria-label={[
            team.name,
            kind,
            ...(unreadTotal ? [t("unread", { count: unreadTotal })] : []),
          ].join(", ")}
          title={[team.name, kind].join(", ")}
          disclosure
          aria-expanded={open}
          onClick={toggle}
        >
          <ChevronDown size={16} aria-hidden="true" />
          <Avatar src={team.avatar_url} name={team.name} />
          <span className="communication-conversation-copy">
            <strong className="communication-team-name">{team.name}</strong>
            {team.archived_at && <small>{kind}</small>}
          </span>
          {unreadTotal > 0 && (
            <span
              className="communication-counter"
              role="status"
              aria-label={t("unread", { count: unreadTotal })}
            >
              {unreadTotal}
            </span>
          )}
        </NavigationButton>
        {canEdit || team.my_role === "owner" ? (
          <ActionDropdown
            label={menu}
            align="end"
            lazy
            trigger={(props) => (
              <NavigationButton {...props} aria-label={menu} title={menu} aria-pressed={!!section}>
                <MoreHorizontal size={18} />
              </NavigationButton>
            )}
          >
            {(close) => (
              <>
                <MenuAction
                  aria-label={members}
                  onClick={() => {
                    close();
                    navigate(team.id, "", "members");
                  }}
                >
                  <Users /> {t("teamMembers")}
                </MenuAction>
                {canEdit && (
                  <MenuAction
                    aria-label={t("teamNewChannelFor", { name: team.name })}
                    onClick={() => {
                      close();
                      navigate(team.id, "new-channel");
                    }}
                  >
                    <Plus /> {t("createChannel")}
                  </MenuAction>
                )}
                {team.my_role === "owner" && (
                  <MenuAction
                    aria-label={settings}
                    onClick={() => {
                      close();
                      navigate(team.id, "", "settings");
                    }}
                  >
                    <Settings2 /> {t("teamSettings")}
                  </MenuAction>
                )}
              </>
            )}
          </ActionDropdown>
        ) : (
          <NavigationButton
            aria-label={members}
            title={members}
            aria-pressed={section === "members"}
            onClick={() => navigate(team.id, "", "members")}
          >
            <Users size={17} />
          </NavigationButton>
        )}
      </div>
      {open &&
        (channels.length ? (
          <ul className="ui-plain-list ui-selection-list">
            {channels.map((channel) => {
              const conversation = activity.get(channel.conversation_id);
              const unread = conversation?.unread_count ?? 0;
              return (
                <li key={channel.id} className="communication-channel-row">
                  <SelectionButton
                    data-pane-trigger=""
                    variant="list"
                    selected={selected === channel.conversation_id}
                    onClick={() => navigate(team.id, channel.conversation_id)}
                  >
                    {channel.archived_at ? (
                      <Archive size={16} aria-label={t("archivedChannel")} />
                    ) : channel.mode === "private" ? (
                      <LockKeyhole size={16} aria-label={t("channelPrivate")} />
                    ) : channel.mode === "announcement" ? (
                      <Megaphone size={16} aria-label={t("channelAnnouncement")} />
                    ) : channel.can_write === false ? (
                      <LockKeyhole size={16} aria-label={t("channelReadOnly")} />
                    ) : (
                      <Hash size={17} aria-hidden="true" />
                    )}
                    {channel.can_write === false &&
                      !channel.archived_at &&
                      channel.mode !== "discussion" && (
                        <span className="sr-only">{t("channelReadOnly")}</span>
                      )}
                    <span className="communication-conversation-copy">
                      <Tooltip label={channel.name}>
                        <span className="communication-channel-name" data-unread={unread > 0}>
                          {channel.name}
                        </span>
                      </Tooltip>
                      {conversation && (
                        <span className="communication-last">
                          <ConversationPreview conversation={conversation} channel />
                          {conversation.last_message && (
                            <ConversationTime conversation={conversation} />
                          )}
                        </span>
                      )}
                    </span>
                    {unread > 0 && (
                      <span
                        className="communication-counter"
                        role="status"
                        aria-label={t("unread", { count: unread })}
                      >
                        {unread}
                      </span>
                    )}
                  </SelectionButton>
                </li>
              );
            })}
          </ul>
        ) : loading ? (
          <LoadingState layout="inline" />
        ) : canEdit ? (
          <NavigationButton
            size="default"
            aria-label={t("teamNewChannelFor", { name: team.name })}
            onClick={() => navigate(team.id, "new-channel")}
          >
            <Plus size={16} /> {t("createChannel")}
          </NavigationButton>
        ) : (
          <p className="communication-note">{t("noChannels")}</p>
        ))}
    </section>
  );
}
