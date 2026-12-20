import type { ChannelRead, OwnershipChange, TeamMemberRead, TeamRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  PanelHeader,
  Select,
  SettingRow,
  SettingsList,
  useAuthUser,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { useRecipientDirectory } from "@bod/school";
import { useState } from "react";

import { auditTitles } from "../../i18n/audit";
import { usePeopleAccounts } from "../../people/hooks/usePeopleAccounts";
import { useTeamActions, useTeamHistory, useTeamMembers } from "../api";

type TeamContext = { team: TeamRead; members: TeamMemberRead[] };

export function TeamAdministration({
  team,
  channels,
  history,
  onDone,
}: {
  team: TeamRead;
  channels: ChannelRead[];
  history: boolean;
  onDone: () => void;
}) {
  const members = useTeamMembers(team.id);
  if (members.isPending) return <LoadingState />;
  if (members.isError) return <ErrorState error={members.error} onRetry={members.refetch} />;
  return history ? (
    <AccessHistory team={team} channels={channels} members={members.data} />
  ) : (
    <Owners team={team} members={members.data} onDone={onDone} />
  );
}

function Owners({ team, members, onDone }: TeamContext & { onDone: () => void }) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const teachers = useRecipientDirectory("communication", "teacher");
  const { accounts } = usePeopleAccounts();
  const confirm = useConfirm();
  const actions = useTeamActions();
  const [operation, setOperation] = useState<OwnershipChange["operation"]>("add_owner");
  const [selected, select] = useState("");
  const [history, setHistory] = useState(false);
  const transfer = operation === "transfer";
  if (teachers.allowed && teachers.isPending) return <LoadingState />;
  if (teachers.allowed && teachers.isError)
    return <ErrorState error={teachers.error} onRetry={teachers.refetch} />;
  const teaching = new Set(teachers.data?.filter((row) => row.is_active).map((row) => row.id));
  const candidates = members.filter(
    (person) =>
      person.user_id !== user?.id &&
      (transfer || person.role !== "owner") &&
      (!teachers.allowed ||
        teaching.has(person.user_id) ||
        accounts.get(person.user_id)?.roles.includes("teacher")),
  );
  const member = candidates.find((candidate) => candidate.user_id === selected);
  const action = t(transfer ? "transferTeam" : "addOwner");
  return (
    <div className="ui-stack">
      <PanelHeader title={team.name} description={t("ownerAccess")} />
      <SettingsList>
        <SettingRow title={t("ownersTab")}>
          <ChoiceGroup<OwnershipChange["operation"]>
            label={t("ownersTab")}
            value={operation}
            disabled={actions.isPending}
            options={[
              { value: "add_owner", label: t("addOwner") },
              { value: "transfer", label: t("transferTeam") },
            ]}
            onChange={(next) => {
              setOperation(next);
              select("");
              setHistory(false);
              actions.reset();
            }}
          />
        </SettingRow>
        {!candidates.length ? (
          <EmptyState title={t("noOwnerCandidate")} />
        ) : (
          <>
            <SettingRow title={t("ownerRecipient")}>
              <Select
                searchable
                aria-label={t("ownerRecipient")}
                value={member?.user_id ?? ""}
                disabled={actions.isPending}
                onValueChange={(id) => {
                  select(id);
                  setHistory(false);
                  actions.reset();
                }}
              >
                <option value="">{t("chooseTeacher")}</option>
                {candidates.map((person) => (
                  <option key={person.user_id} value={person.user_id}>
                    {person.display_label}
                  </option>
                ))}
              </Select>
            </SettingRow>
            <Checkbox
              label={t("historyAccess")}
              checked={history}
              disabled={!member || actions.isPending}
              onChange={(event) => setHistory(event.target.checked)}
            />
          </>
        )}{" "}
      </SettingsList>
      {!!candidates.length && (
        <>
          {actions.isError && <ErrorState error={actions.error} />}
          <div className="page-actions">
            <Button
              isLoading={actions.isPending}
              disabled={!member || !team.revision}
              onClick={() => {
                if (!member || !team.revision) return;
                const revision = team.revision;
                confirm({
                  title: action,
                  description: t(transfer ? "transferConfirm" : "ownerConfirm", {
                    name: member.display_label,
                    team: team.name,
                  }),
                  confirmLabel: action,
                  destructive: transfer,
                  onConfirm: async () => {
                    await actions.ownership(team.id, {
                      user_id: member.user_id,
                      operation,
                      history_access: history ? "all" : "since_join",
                      expected_revision: revision,
                    });
                    onDone();
                  },
                });
              }}
            >
              {action}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function AccessHistory({ team, members, channels }: TeamContext & { channels: ChannelRead[] }) {
  const { t } = useTranslation("communication");
  const history = useTeamHistory(team.id);
  const names = new Map(members.map((member) => [member.user_id, member.display_label]));
  const channelNames = new Map(channels.map((channel) => [channel.id, channel.name]));
  const name = (id: string) => names.get(id) ?? t("unknownMember");
  const events = history.data ?? [];
  return (
    <div className="ui-stack">
      <PanelHeader title={team.name} />
      {history.isError ? (
        <ErrorState error={history.error} onRetry={history.refetch} />
      ) : history.isPending ? (
        <LoadingState />
      ) : !events.length ? (
        <EmptyState title={t("historyEmpty")} />
      ) : (
        <ol className="ui-plain-list ui-stack">
          {events.map((event) => {
            const title = auditTitles[event.event_code]?.key;
            const channel = event.channel_id && channelNames.get(event.channel_id);
            const rights = [
              event.can_read !== null &&
                t(event.can_read ? (event.can_write ? "teamWrite" : "teamRead") : "teamHidden"),
              event.can_moderate && t("permissionModerate"),
              event.can_pin && t("permissionPin"),
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <li key={JSON.stringify(event)}>
                <strong>
                  {[title ? t(title) : t("accessChange"), channel].filter(Boolean).join(" / ")}
                </strong>
                {event.user_id && (
                  <div>{[name(event.user_id), rights].filter(Boolean).join(", ")}</div>
                )}
                <small>
                  {event.actor_user_id && t("changedBy", { name: name(event.actor_user_id) })}{" "}
                  <DateText value={event.created_at} includeTime />
                </small>
              </li>
            );
          })}
        </ol>
      )}
      <Pagination
        offset={history.offset}
        count={events.length}
        pending={history.isFetching}
        onChange={history.setOffset}
      />
    </div>
  );
}
