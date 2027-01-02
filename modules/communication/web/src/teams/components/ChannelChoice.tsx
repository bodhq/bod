import type { ChannelChoiceProps } from "@bod/school";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  SectionLink,
  Select,
  Stack,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useEffect, useState } from "react";

import { useChannelDirectory, useChannels, useTeams } from "../api";

// pro vyber kanalu, pro vyber osob pouzij PeoplePicker.
export function ChannelChoice({
  groupIds,
  subjectId,
  value,
  onChange,
  writable = true,
}: ChannelChoiceProps) {
  const { t } = useTranslation("communication");
  const can = usePermissions();
  return can("communication.use") ? (
    <AvailableChannels
      groupIds={groupIds}
      subjectId={subjectId}
      value={value}
      onChange={onChange}
      writable={writable}
    />
  ) : (
    <p>{t("channelChoice.permission")}</p>
  );
}

function AvailableChannels({ groupIds, subjectId, value, onChange, writable }: ChannelChoiceProps) {
  const { t } = useTranslation("communication");
  const [team, selectTeam] = useState(value?.team_id ?? "");
  const teams = useTeams();
  const channels = useChannels(team);
  const matching = (teams.data ?? []).filter(
    (row) =>
      !row.archived_at &&
      (!groupIds || row.group_id === null || groupIds.includes(row.group_id)) &&
      (!subjectId || row.subject_id === null || row.subject_id === subjectId),
  );
  const choices =
    channels.data?.filter((row) => row.can_read && (!writable || row.can_write)) ?? [];
  const validTeam = matching.some((row) => row.id === team);
  const validChannel = !value || choices.some((row) => row.id === value.id);
  useEffect(() => {
    if (team && teams.isSuccess && !validTeam) {
      selectTeam("");
      onChange(null);
    } else if (value && channels.isSuccess && !validChannel) onChange(null);
  }, [team, teams.isSuccess, validTeam, value, channels.isSuccess, validChannel, onChange]);
  return (
    <Stack>
      {teams.isPending ? (
        <LoadingState layout="field" />
      ) : teams.error ? (
        <ErrorState error={teams.error} onRetry={() => teams.refetch()} />
      ) : !matching.length ? (
        <EmptyState title={t("channelChoice.noTeams")} />
      ) : (
        <Select
          searchable
          label={t("channelChoice.team")}
          value={team}
          onValueChange={(id) => {
            selectTeam(id);
            onChange(null);
          }}
        >
          <option value="">{t("channelChoice.chooseTeam")}</option>
          {matching.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </Select>
      )}
      {!!team &&
        (channels.isPending ? (
          <LoadingState layout="field" />
        ) : channels.error ? (
          <ErrorState error={channels.error} onRetry={() => channels.refetch()} />
        ) : !choices.length ? (
          <EmptyState title={t(writable ? "channelChoice.empty" : "channelChoice.noReadable")} />
        ) : (
          <Select
            label={t("channelChoice.channel")}
            value={value?.id ?? ""}
            onValueChange={(id) => onChange(choices.find((row) => row.id === id) ?? null)}
          >
            <option value="">{t("channelChoice.choose")}</option>
            {choices.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
        ))}
    </Stack>
  );
}

export function ChannelLink({ id }: { id: string }) {
  const { t } = useTranslation("communication");
  const directory = useChannelDirectory();
  const channel = Array.from(directory.channels.values()).find(
    (row) => row.id === id && row.can_read === true,
  );
  if (!channel) {
    if (directory.pending) return <LoadingState layout="inline" />;
    if (directory.error) return <ErrorState error={directory.error} onRetry={directory.retry} />;
    return <p>{t("unavailableChannel")}</p>;
  }
  const query = new URLSearchParams({
    pane: "teams",
    team: channel.team_id,
    conversation: channel.conversation_id,
  });
  return (
    <SectionLink href={`/app/communication?${query}`}>
      {t("openChannelName", { name: channel.name })}
    </SectionLink>
  );
}
