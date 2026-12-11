import type { TeamRead } from "@bod/api-client";

import {
  Avatar,
  Button,
  Checkbox,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  useAuthUser,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { RecipientPicker } from "@bod/school";
import { useState } from "react";

import { useTeamActions, useTeamMembers } from "./api";

export function TeamMembers({ team, onClose }: { team: TeamRead; onClose: () => void }) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const list = useTeamMembers(team.id);
  const actions = useTeamActions();
  const confirm = useConfirm();
  const [person, setPerson] = useState<string[]>([]);
  const [history, setHistory] = useState(false);
  return (
    <Dialog
      open
      size="wide"
      title={t("teamMembers")}
      description={team.name}
      onClose={onClose}
      busy={actions.isPending}
      showCancel
    >
      <div className="ui-stack">
        {team.can_manage && (
          <form
            className="ui-stack"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!person[0] || !history || actions.isPending) return;
              try {
                await actions.member(team.id, {
                  user_id: person[0],
                  active: true,
                  history_access: "all",
                });
                setPerson([]);
                setHistory(false);
              } catch {
                /* chybu zobrazuje stav prikazu */
              }
            }}
          >
            <RecipientPicker
              multiple={false}
              label={t("addMember")}
              value={person}
              onChange={setPerson}
              excludeIds={list.data?.map((row) => row.user_id) ?? []}
            />
            <Checkbox
              label={t("historyAccess")}
              checked={history}
              onChange={(event) => setHistory(event.target.checked)}
            />
            <div className="page-actions">
              <Button type="submit" disabled={!person[0] || !history} isLoading={actions.isPending}>
                {t("addMember")}
              </Button>
            </div>
          </form>
        )}
        {list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data?.length ? (
          <EmptyState title={t("empty")} />
        ) : (
          <ul className="ui-plain-list">
            {list.data.map((row) => (
              <RecordRow
                key={row.user_id}
                title={
                  <span className="flex items-center gap-2">
                    <Avatar name={row.name} />
                    {row.name}
                  </span>
                }
                actions={
                  team.can_manage && row.role !== "owner" && row.user_id !== user?.id ? (
                    <Button
                      variant="secondary"
                      tone="danger"
                      disabled={actions.isPending}
                      onClick={() =>
                        confirm({
                          title: t("remove"),
                          description: t("teamRemoveHint"),
                          confirmLabel: t("remove"),
                          destructive: true,
                          onConfirm: () =>
                            actions.member(team.id, { user_id: row.user_id, active: false }),
                        })
                      }
                    >
                      {t("remove")}
                    </Button>
                  ) : undefined
                }
              >
                <p>{t(row.role === "owner" ? "teamOwner" : "teamMember")}</p>
                <DateText value={row.joined_at} />
              </RecordRow>
            ))}
          </ul>
        )}
        <Pagination
          offset={list.offset}
          count={list.data?.length ?? 0}
          pending={list.isFetching}
          onChange={list.setOffset}
        />
        {actions.isError && <ErrorState error={actions.error} />}
      </div>
    </Dialog>
  );
}
