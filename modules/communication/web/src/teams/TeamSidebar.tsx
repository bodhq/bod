import type { ChannelRead, TeamRead } from "@bod/api-client";

import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  SelectionButton,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { ArrowLeft, Hash, Plus, RefreshCw, Settings, Shield, Users } from "lucide-react";
import { useState } from "react";

import { useChannels, useTeamActions, useTeams } from "./api";
import { ChannelPermissions } from "./ChannelPermissions";
import { TeamMembers } from "./TeamMembers";
import { TeamSync } from "./TeamSync";

export function TeamSidebar({
  teamId,
  selected,
  onTeam,
  onChannel,
  onCreate,
}: {
  teamId: string;
  selected: string;
  onTeam: (id: string) => void;
  onChannel: (channel: ChannelRead, team: TeamRead) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("communication");
  const teams = useTeams();
  const channels = useChannels(teamId);
  const team = teams.data?.find((row) => row.id === teamId);
  const actions = useTeamActions();
  const confirm = useConfirm();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [members, setMembers] = useState(false);
  const [sync, setSync] = useState(false);
  const [permissionChannel, setPermissionChannel] = useState<ChannelRead | null>(null);
  if (!team)
    return (
      <Panel className="ui-stack">
        <PanelHeader
          title={t("teams")}
          actions={
            <Button variant="secondary" onClick={onCreate}>
              {t("newTeam")}
            </Button>
          }
        />
        {teams.isPending ? (
          <LoadingState />
        ) : teams.isError ? (
          <ErrorState error={teams.error} onRetry={teams.refetch} />
        ) : !teams.data.length ? (
          <EmptyState title={t("noTeams")} />
        ) : (
          <ul className="ui-plain-list">
            {teams.data.map((row) => (
              <li key={row.id}>
                <SelectionButton selected={false} onClick={() => onTeam(row.id)}>
                  <Users size={20} />
                  <span className="ui-stack gap-1">
                    <strong>{row.name}</strong>
                    <small>
                      {t(
                        row.archived_at
                          ? "archivedTeam"
                          : row.kind === "teaching"
                            ? "teachingTeam"
                            : "projectTeam",
                      )}
                    </small>
                  </span>
                </SelectionButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={team.name}
        actionLayout="inline"
        actions={
          <>
            <NavigationButton aria-label={t("backToTeams")} onClick={() => onTeam("")}>
              <ArrowLeft size={18} />
            </NavigationButton>
            <NavigationButton aria-label={t("teamMembers")} onClick={() => setMembers(true)}>
              <Users size={18} />
            </NavigationButton>
          </>
        }
      />
      {team.archived_at && <p>{t("archivedTeamHint")}</p>}
      {channels.isPending ? (
        <LoadingState />
      ) : channels.isError ? (
        <ErrorState error={channels.error} onRetry={channels.refetch} />
      ) : !channels.data.length ? (
        <EmptyState title={t("noChannels")} />
      ) : (
        <ul className="ui-plain-list">
          {channels.data.map((channel) => (
            <li key={channel.id} className="communication-channel-row">
              <SelectionButton
                selected={selected === channel.conversation_id}
                onClick={() => onChannel(channel, team)}
              >
                <Hash size={18} />
                <span className="ui-stack gap-1">
                  <strong>{channel.name}</strong>
                  {!channel.can_write && <small>{t("channelReadOnly")}</small>}
                </span>
              </SelectionButton>
              {channel.can_manage && (
                <NavigationButton
                  aria-label={t("channelPermissionsFor", { name: channel.name })}
                  onClick={() => setPermissionChannel(channel)}
                >
                  <Shield size={16} />
                </NavigationButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {team.can_manage && (
        <>
          {adding ? (
            <form
              className="ui-stack"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!name.trim() || actions.isPending) return;
                try {
                  const channel = await actions.channel(team.id, { name: name.trim() });
                  setName("");
                  setAdding(false);
                  onChannel(channel, team);
                } catch {
                  /* chybu zobrazuje stav prikazu */
                }
              }}
            >
              <Input
                label={t("channelName")}
                required
                maxLength={200}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <div className="page-actions">
                <Button
                  variant="secondary"
                  disabled={actions.isPending}
                  onClick={() => setAdding(false)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={!name.trim()} isLoading={actions.isPending}>
                  {t("createChannel")}
                </Button>
              </div>
            </form>
          ) : (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <Plus size={18} />
              {t("createChannel")}
            </Button>
          )}
          <NavigationButton
            size="default"
            aria-label={t("archiveTeam")}
            disabled={!team.revision}
            onClick={() =>
              confirm({
                title: t("archiveTeam"),
                description: t("archiveTeamHint"),
                confirmLabel: t("archiveTeam"),
                destructive: true,
                onConfirm: () =>
                  actions.archive(team.id, { expected_revision: team.revision ?? "" }),
              })
            }
          >
            <Settings size={16} />
            {t("archiveTeam")}
          </NavigationButton>
        </>
      )}
      {team.can_manage && team.kind === "teaching" && (
        <Button variant="secondary" onClick={() => setSync(true)}>
          <RefreshCw size={18} />
          {t("syncTeam")}
        </Button>
      )}
      {actions.isError && <ErrorState error={actions.error} />}
      {sync && <TeamSync team={team} onClose={() => setSync(false)} />}
      {permissionChannel && (
        <ChannelPermissions
          teamId={team.id}
          channel={permissionChannel}
          onClose={() => setPermissionChannel(null)}
        />
      )}
      {members && <TeamMembers team={team} onClose={() => setMembers(false)} />}
    </Panel>
  );
}
