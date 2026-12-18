import type { ChannelRead, ConversationView, TeamRead } from "@bod/api-client";
import type { useChannelDirectory } from "../api";

import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  SelectionButton,
  searchText,
  useActiveNavigation,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import {
  Archive,
  BookOpen,
  ChevronDown,
  FolderKanban,
  Hash,
  LockKeyhole,
  Plus,
  Search,
  Settings2,
  Users,
} from "lucide-react";
import { useState } from "react";

import {
  ConversationPreview,
  ConversationTime,
} from "../../conversations/components/ConversationRow";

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
  const [query, search] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const term = searchText(query);
  const { teams } = directory;
  const container = useActiveNavigation<HTMLDivElement>(
    !directory.pending ? selected : undefined,
    ".communication-channel-row .ui-selection[aria-pressed=true]",
    "vertical",
  );
  const byTeam = new Map<string, ChannelRead[]>();
  for (const channel of directory.channels.values()) {
    const list = byTeam.get(channel.team_id) ?? [];
    list.push(channel);
    byTeam.set(channel.team_id, list);
  }
  const visible = (teams.data ?? []).flatMap((team) => {
    const teamMatch = searchText(team.name).includes(term);
    const channels = (byTeam.get(team.id) ?? []).filter(
      (row) => teamMatch || searchText(row.name).includes(term),
    );
    return teamMatch || channels.length ? [{ team, channels }] : [];
  });
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <WorkspaceHeader
        title={t("teams")}
        actions={
          <NavigationButton
            aria-label={t("newTeam")}
            title={t("newTeam")}
            onClick={() => navigate("new")}
          >
            <Plus size={18} />
          </NavigationButton>
        }
      />
      <div className="communication-directory-body">
        <form
          className="communication-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(query.trim());
          }}
        >
          <Input
            type="search"
            aria-label={t("teamSearch")}
            placeholder={t("teamSearch")}
            value={query}
            onChange={(event) => search(event.target.value)}
          />
          <NavigationButton
            aria-label={t("searchMessages")}
            title={t("workspace.searchAll")}
            onClick={() => onSearch(query.trim())}
          >
            <Search size={18} />
          </NavigationButton>
        </form>
        <div className="communication-conversations" ref={container}>
          {directory.error && <ErrorState error={directory.error} onRetry={directory.retry} />}
          {teams.isPending ? (
            <LoadingState />
          ) : !visible.length && !directory.error ? (
            <EmptyState
              title={t(term ? "noMatches" : "noTeams")}
              action={
                term ? (
                  <NavigationButton size="default" onClick={() => search("")}>
                    {t("clearSearch")}
                  </NavigationButton>
                ) : (
                  <Button onClick={() => navigate("new")}>{t("newTeam")}</Button>
                )
              }
            />
          ) : (
            visible
              .sort((a, b) => Number(!!a.team.archived_at) - Number(!!b.team.archived_at))
              .map(({ team, channels }) => (
                <TeamGroup
                  key={team.id}
                  team={team}
                  channels={channels}
                  activity={activity}
                  navigate={navigate}
                  selected={selected}
                  section={teamId === team.id ? section : ""}
                  loading={directory.pending}
                  open={!!term || (expanded[team.id] ?? (!team.archived_at || team.id === teamId))}
                  toggle={() => {
                    const active =
                      !!term || (expanded[team.id] ?? (!team.archived_at || team.id === teamId));
                    setExpanded({ ...expanded, [team.id]: !active });
                    search("");
                  }}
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
  const Icon = team.archived_at ? Archive : team.kind === "teaching" ? BookOpen : FolderKanban;
  const kind = t(
    team.archived_at ? "archivedTeam" : team.kind === "teaching" ? "teachingTeam" : "projectTeam",
  );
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
          {team.avatar_url ? (
            <Avatar src={team.avatar_url} name={team.name} />
          ) : (
            <Icon size={18} aria-hidden="true" />
          )}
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
          <ChevronDown size={16} aria-hidden="true" />
        </NavigationButton>
        <NavigationButton
          aria-label={members}
          title={members}
          aria-pressed={section === "members"}
          onClick={() => navigate(team.id, "", "members")}
        >
          <Users size={17} />
        </NavigationButton>
        {team.my_role === "owner" && (
          <NavigationButton
            aria-label={settings}
            title={settings}
            aria-pressed={["settings", "owners", "history"].includes(section)}
            onClick={() => navigate(team.id, "", "settings")}
          >
            <Settings2 size={17} />
          </NavigationButton>
        )}
      </div>
      {open &&
        (channels.length || canEdit ? (
          <ul className="ui-plain-list ui-selection-list">
            {channels.map((channel) => {
              const conversation = activity.get(channel.conversation_id);
              const unread = conversation?.unread_count ?? 0;
              return (
                <li key={channel.id} className="communication-channel-row">
                  <SelectionButton
                    variant="list"
                    selected={selected === channel.conversation_id}
                    onClick={() => navigate(team.id, channel.conversation_id)}
                  >
                    {channel.archived_at ? (
                      <Archive size={16} aria-label={t("archivedChannel")} />
                    ) : channel.can_write === false ? (
                      <LockKeyhole size={16} aria-label={t("channelReadOnly")} />
                    ) : (
                      <Hash size={17} aria-hidden="true" />
                    )}
                    <span className="communication-conversation-copy">
                      <span className="communication-conversation-heading">
                        <strong title={channel.name}>{channel.name}</strong>
                      </span>
                      {conversation && (
                        <span className="communication-last">
                          <ConversationPreview conversation={conversation} />
                          <ConversationTime conversation={conversation} />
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
            {canEdit && (
              <li>
                <NavigationButton
                  size="default"
                  aria-label={t("teamNewChannelFor", { name: team.name })}
                  onClick={() => navigate(team.id, "new-channel")}
                >
                  <Plus size={16} />
                  {t("createChannel")}
                </NavigationButton>
              </li>
            )}
          </ul>
        ) : loading ? (
          <LoadingState layout="inline" />
        ) : (
          <p className="communication-note">{t("noChannels")}</p>
        ))}
    </section>
  );
}
