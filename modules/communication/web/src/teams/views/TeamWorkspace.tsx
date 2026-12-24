import type { ChannelRead, ConversationView, TeamRead } from "@bod/api-client";
import type { useChannelDirectory } from "../api";

import {
  Avatar,
  Button,
  CreateButton,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  SelectionButton,
  useConfirm,
  useTranslation,
  WorkspaceDocument,
  WorkspaceHeader,
} from "@bod/core";
import {
  Archive,
  ArrowLeft,
  ChevronRight,
  Hash,
  History,
  MessagesSquare,
  Plus,
  UserCog,
} from "lucide-react";

import { ConversationRow } from "../../conversations/components/ConversationRow";
import { useTeamActions } from "../api";
import { ChannelPermissions } from "../components/ChannelPermissions";
import { IdentityAction } from "../components/IdentityAction";
import { TeamAdministration } from "../components/TeamAdministration";
import { TeamMembers } from "../components/TeamMembers";

export function TeamWorkspace({
  teamId,
  section,
  directory,
  activity,
  pending,
  error,
  retry,
  navigate,
}: {
  teamId: string;
  section: string;
  directory: ReturnType<typeof useChannelDirectory>;
  activity: ConversationView[];
  pending: boolean;
  error: unknown;
  retry: () => void;
  navigate: (team: string, conversation?: string, section?: string) => void;
}) {
  const { t } = useTranslation("communication");
  const teams = directory.teams.data ?? [];
  const team = teams.find((item) => item.id === teamId);
  const channel = Array.from(directory.channels.values()).find(
    (item) => item.team_id === teamId && item.id === section,
  );
  const settings = section === "settings";
  const people = section === "members";
  const administration = section === "owners" || section === "history";
  const editChannel =
    team?.can_manage && !team.archived_at && channel && (channel.can_manage || channel.archived_at);
  if (section)
    return (
      <Panel surface="plain" padded={false} className="communication-directory">
        <WorkspaceHeader
          title={t(
            settings
              ? "teamSettings"
              : people
                ? "teamMembers"
                : section === "owners"
                  ? "ownersTab"
                  : section === "history"
                    ? "accessHistory"
                    : channel?.archived_at
                      ? "archivedChannel"
                      : "channelPermissions",
          )}
          leading={
            <NavigationButton
              aria-label={t(administration || channel ? "teamSettings" : "backToTeams")}
              title={t(administration || channel ? "teamSettings" : "backToTeams")}
              onClick={() => navigate(teamId, "", administration || channel ? "settings" : "")}
            >
              <ArrowLeft size={18} />
            </NavigationButton>
          }
          actions={
            settings && team?.my_role === "owner" ? (
              <IdentityAction key={team.id} team={team} />
            ) : editChannel && team && channel ? (
              <>
                <IdentityAction key={channel.id} team={team} channel={channel} />
                <NavigationButton
                  aria-label={t("teamGoToChannel")}
                  title={t("teamGoToChannel")}
                  onClick={() => navigate(teamId, channel.conversation_id)}
                >
                  <MessagesSquare size={18} />
                </NavigationButton>
              </>
            ) : null
          }
        />
        <WorkspaceDocument>
          {settings && team?.my_role === "owner" ? (
            <TeamSettings
              key={team.id}
              team={team}
              channels={[...directory.channels.values()].filter((row) => row.team_id === teamId)}
              navigate={navigate}
            />
          ) : people && team ? (
            <TeamMembers key={team.id} team={team} />
          ) : administration &&
            team?.my_role === "owner" &&
            (section === "history" || team.can_manage) ? (
            <TeamAdministration
              key={team.id}
              team={team}
              channels={[...directory.channels.values()].filter((item) => item.team_id === team.id)}
              history={section === "history"}
              onDone={() => navigate(teamId, "", "settings")}
            />
          ) : editChannel && channel?.archived_at ? (
            <PanelHeader
              variant="page"
              title={channel.name}
              description={t("archivedChannelHint")}
            />
          ) : channel?.can_manage && team?.can_manage && !team.archived_at ? (
            <ChannelPermissions key={channel.id} channel={channel} teamName={team.name} />
          ) : directory.pending ? (
            <LoadingState />
          ) : directory.error ? (
            <ErrorState error={directory.error} onRetry={directory.retry} />
          ) : (
            <EmptyState title={t("workspace.channelUnavailable")} />
          )}
        </WorkspaceDocument>
      </Panel>
    );
  const destination = team ?? (teams.length === 1 ? teams[0] : undefined);
  const names = new Map(teams.map((item) => [item.id, item.name]));
  const rows = activity.flatMap((conversation) => {
    const target = directory.channels.get(conversation.id);
    return target ? [{ target, conversation }] : [];
  });
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <WorkspaceHeader title={t("teamActivity")} />
      <div className="communication-directory-body">
        {directory.error || error ? (
          <ErrorState
            error={directory.error ?? error}
            onRetry={directory.error ? directory.retry : retry}
          />
        ) : pending || directory.pending ? (
          <LoadingState />
        ) : !rows.length ? (
          <EmptyState
            title={t(teams.length ? "noChannels" : "noTeams")}
            action={
              !teams.length ? (
                <CreateButton onClick={() => navigate("new")}>{t("newTeam")}</CreateButton>
              ) : destination?.can_manage && !destination.archived_at ? (
                <CreateButton onClick={() => navigate(destination.id, "new-channel")}>
                  {t("createChannel")}
                </CreateButton>
              ) : undefined
            }
          />
        ) : (
          <div className="communication-conversations">
            <ul className="ui-plain-list ui-selection-list">
              {rows.map(({ target, conversation }) => (
                <ConversationRow
                  key={target.id}
                  conversation={conversation}
                  selected={false}
                  pending={false}
                  channel
                  title={[names.get(target.team_id), target.name].filter(Boolean).join(" / ")}
                  onRetry={retry}
                  onOpen={() => navigate(target.team_id, target.conversation_id)}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

function TeamSettings({
  team,
  channels,
  navigate,
}: {
  team: TeamRead;
  channels: ChannelRead[];
  navigate: (team: string, conversation?: string, section?: string) => void;
}) {
  const { t } = useTranslation("communication");
  const actions = useTeamActions();
  const confirm = useConfirm();
  const archived = !!team.archived_at;
  const canEdit = team.can_manage && !archived;
  const open = (section: string) => navigate(team.id, "", section);
  const archiveLabel = t(archived ? "restoreTeam" : "archiveTeam");
  return (
    <div className="ui-stack">
      <PanelHeader
        variant="page"
        title={team.name}
        icon={<Avatar name={team.name} src={team.avatar_url} />}
        description={team.description}
      />
      <div className="page-actions">
        {canEdit && (
          <Button variant="secondary" onClick={() => open("owners")}>
            <UserCog size={16} />
            {t("ownersTab")}
          </Button>
        )}
        <Button variant="secondary" onClick={() => open("history")}>
          <History size={16} />
          {t("accessHistory")}
        </Button>
      </div>
      {canEdit && (
        <>
          <PanelHeader
            title={t("workspace.channels")}
            description={t("channelSettingsHint")}
            actions={
              <Button size="sm" onClick={() => navigate(team.id, "new-channel", "settings")}>
                <Plus size={16} />
                {t("createChannel")}
              </Button>
            }
          />
          {!channels.length ? (
            <EmptyState title={t("noChannels")} />
          ) : (
            <ul className="ui-plain-list ui-selection-list">
              {channels.map((row) => (
                <li key={row.id}>
                  <SelectionButton
                    variant="list"
                    selected={false}
                    onClick={() => open(row.id)}
                    disabled={!row.can_manage && !row.archived_at}
                  >
                    {row.archived_at ? <Archive size={16} /> : <Hash size={16} />}
                    <span className="communication-conversation-copy">
                      <strong>{row.name}</strong>
                      <small>
                        {row.archived_at
                          ? t("archivedChannel")
                          : row.description || t("channelPermissions")}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </SelectionButton>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <PanelHeader
        title={t(archived ? "archivedTeam" : "archiveTeam")}
        description={archived ? t("archivedTeamHint") : t("archiveTeamHint")}
        actions={
          <Button
            variant="secondary"
            tone={archived ? undefined : "danger"}
            disabled={!team.revision || (!archived && !canEdit)}
            isLoading={actions.isPending}
            onClick={() =>
              confirm({
                title: archiveLabel,
                description: archived
                  ? t("restoreTeamHint", { team: team.name })
                  : t("archiveTeamHint"),
                confirmLabel: archiveLabel,
                destructive: !archived,
                onConfirm: () =>
                  archived
                    ? actions.restore(team.id, { expected_revision: team.revision ?? "" })
                    : actions.archive(team.id, { expected_revision: team.revision ?? "" }),
              })
            }
          >
            {archiveLabel}
          </Button>
        }
      />
      {actions.isError && <ErrorState error={actions.error} />}
    </div>
  );
}
