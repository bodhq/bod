import type { TeamRead } from "@bod/api-client";

import {
  Avatar,
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  textMatcher,
  useAuthUser,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { RefreshCw, UserMinus, UserPlus, Users } from "lucide-react";
import { useState } from "react";

import { AccessReview } from "../../people/components/AccessReview";
import { InvitePicker, PeoplePicker } from "../../people/components/PeoplePicker";
import { PersonCard } from "../../people/components/PersonCard";
import { useAccessBatch } from "../../people/hooks/useAccessBatch";
import { usePeopleAccounts } from "../../people/hooks/usePeopleAccounts";
import { maxSelectedMembers } from "../../people/selection";
import { useTeamActions, useTeamMembers } from "../api";
import { TeamSync } from "./TeamSync";

export function TeamMembers({ team }: { team: TeamRead }) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const list = useTeamMembers(team.id);
  const { accounts } = usePeopleAccounts();
  const actions = useTeamActions();
  const confirm = useConfirm();
  const [mode, setMode] = useState<"list" | "add" | "remove" | "sync">("list");
  const [query, search] = useState("");
  const [selection, select] = useState<string[]>([]);
  const canEdit = team.can_manage && !team.archived_at;
  const members = list.data ?? [];
  const current = new Set(members.map((person) => person.user_id));
  const removable = members.filter(
    (person) => person.role !== "owner" && person.user_id !== user?.id,
  );
  const removableIds = new Set(removable.map((person) => person.user_id));
  const matchesPerson = textMatcher(query);
  const filtered = members.filter((person) =>
    matchesPerson(person.name, person.handle, accounts.get(person.user_id)?.handle),
  );
  const adding = mode === "add";
  const pending = selection.filter((id) => (adding ? !current.has(id) : removableIds.has(id)));
  const batch = useAccessBatch({
    target: "teams",
    id: team.id,
    operation: adding ? "add" : "remove",
    users: canEdit && (adding || mode === "remove") ? pending : [],
  });
  const busy = batch.pending || actions.isPending;
  if (list.isPending) return <LoadingState layout="list" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={list.refetch} />;
  const update = (ids: string[]) => {
    batch.reset();
    select(ids);
  };
  async function apply() {
    if (!canEdit || !batch.ready) return;
    try {
      await batch.save();
      select([]);
      setMode("list");
    } catch {
      // chybu zobrazi nahled, vyber zustane zachovany
    }
  }
  return (
    <Panel surface="plain" padded={false} className="ui-stack">
      <PanelHeader
        variant="page"
        title={team.name}
        icon={team.avatar_url && <Avatar name={team.name} src={team.avatar_url} />}
        eyebrow={t("teamMemberTotal", { count: members.length })}
        description={team.description?.trim() || t("teamMembersHint")}
      />
      {canEdit && (
        <ChoiceGroup
          label={t("teamMembers")}
          value={mode}
          disabled={busy}
          variant="filter"
          layout="grid"
          className={team.kind === "teaching" ? "communication-teaching-modes" : undefined}
          onChange={(next) => {
            actions.reset();
            setMode(next);
            update([]);
            search("");
          }}
          options={[
            { value: "list", label: t("members"), icon: <Users size={17} /> },
            { value: "add", label: t("teamAdd"), icon: <UserPlus size={17} /> },
            { value: "remove", label: t("remove"), icon: <UserMinus size={17} /> },
            ...(team.kind === "teaching"
              ? [
                  {
                    value: "sync" as const,
                    label: t("syncFromGroup"),
                    icon: <RefreshCw size={17} />,
                  },
                ]
              : []),
          ]}
        />
      )}
      {!canEdit || mode === "list" ? (
        <>
          <div className="ui-pane-filters">
            <Input
              type="search"
              aria-label={t("teamFindPeople")}
              placeholder={t("teamFindPeople")}
              value={query}
              onChange={(event) => search(event.target.value)}
            />
          </div>
          {!filtered.length ? (
            <EmptyState title={t("people.empty")} />
          ) : (
            <ul className="ui-plain-list communication-members">
              {filtered.map((row) => (
                <li key={row.user_id}>
                  <PersonCard
                    person={{
                      id: row.user_id,
                      name: row.name,
                      avatarUrl: row.avatar_url ?? accounts.get(row.user_id)?.avatar,
                      username: accounts.get(row.user_id)?.handle ?? row.handle,
                      canStartDm: row.can_start_dm,
                      detail: t(row.role === "owner" ? "teamOwner" : "teamMember"),
                      joinedAt: row.joined_at,
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : mode === "sync" ? (
        <TeamSync
          teamId={team.id}
          members={members}
          actions={actions}
          onSaved={() => setMode("list")}
        />
      ) : (
        <>
          {adding ? (
            <InvitePicker
              exclude={[...current]}
              limit={maxSelectedMembers}
              value={selection}
              onChange={update}
              disabled={busy}
            />
          ) : (
            <PeoplePicker
              people={removable.map((person) => ({
                id: person.user_id,
                name: person.name,
                handle: person.handle,
                avatar: person.avatar_url,
              }))}
              value={selection}
              onChange={update}
              disabled={busy}
            />
          )}
          <AccessReview batch={batch} />
          <div className="page-actions">
            <Button
              tone={adding ? undefined : "danger"}
              isLoading={batch.pending || batch.checking}
              disabled={!batch.ready}
              onClick={() => {
                if (adding) void apply();
                else
                  confirm({
                    title: t("teamRemoveSelected", { count: pending.length }),
                    description: t("teamRemoveHint"),
                    confirmLabel: t("remove"),
                    destructive: true,
                    onConfirm: apply,
                  });
              }}
            >
              {t(adding ? "teamAddSelected" : "teamRemoveSelected", {
                count: batch.count ?? pending.length,
              })}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}
