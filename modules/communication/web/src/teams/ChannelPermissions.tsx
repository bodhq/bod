import type { ChannelRead, TeamMemberRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  collectPages,
  Dialog,
  ErrorState,
  LoadingState,
  request,
  Select,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { teamApi, useTeamActions } from "./api";

export function ChannelPermissions({
  teamId,
  channel,
  onClose,
}: {
  teamId: string;
  channel: ChannelRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("communication");
  const permissions = useQuery({
    queryKey: ["communication", "channel-permissions", channel.id],
    queryFn: ({ signal }) => teamApi.permissions(teamId, channel.id, signal),
  });
  const members = useQuery({
    queryKey: ["communication", "channel-people", channel.conversation_id],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<TeamMemberRead[]>("GET", `/api/v1/communication/teams/${teamId}/members`, {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });
  const [selected, setSelected] = useState("");
  const [values, setValues] = useState({
    read: true,
    write: true,
    moderate: false,
    history: false,
  });
  const actions = useTeamActions();
  const current = permissions.data?.find((row) => row.user_id === selected);
  const grantingRead = current && !current.can_read && values.read;
  return (
    <Dialog
      open
      title={t("channelPermissions")}
      description={channel.name}
      onClose={onClose}
      busy={actions.isPending}
      showCancel
    >
      {permissions.isPending || members.isPending ? (
        <LoadingState />
      ) : permissions.isError || members.isError ? (
        <ErrorState
          error={permissions.error ?? members.error}
          onRetry={() => {
            void permissions.refetch();
            void members.refetch();
          }}
        />
      ) : (
        <form
          className="ui-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!current || (grantingRead && !values.history) || actions.isPending) return;
            try {
              await actions.permission(teamId, channel.id, {
                user_id: selected,
                can_read: values.read,
                can_write: values.read && values.write,
                can_moderate: values.read && values.moderate,
                ...(grantingRead ? { history_access: "all" as const } : {}),
              });
              setSelected("");
            } catch {
              /* chybu zobrazuje stav prikazu */
            }
          }}
        >
          <Select
            searchable
            label={t("channelPerson")}
            value={selected}
            onValueChange={(id) => {
              setSelected(id);
              const row = permissions.data?.find((item) => item.user_id === id);
              setValues({
                read: row?.can_read ?? true,
                write: row?.can_write ?? true,
                moderate: row?.can_moderate ?? false,
                history: false,
              });
            }}
          >
            <option value="">{t("choosePerson")}</option>
            {permissions.data
              ?.filter((row) => row.role !== "owner")
              .map((row) => (
                <option key={row.user_id} value={row.user_id}>
                  {members.data?.find((person) => person.user_id === row.user_id)?.name ??
                    t("unknownPerson")}
                </option>
              ))}
          </Select>
          {current && (
            <>
              <Checkbox
                label={t("permissionRead")}
                checked={values.read}
                onChange={(event) => setValues({ ...values, read: event.target.checked })}
              />
              <Checkbox
                label={t("permissionWrite")}
                checked={values.read && values.write}
                disabled={!values.read}
                onChange={(event) => setValues({ ...values, write: event.target.checked })}
              />
              <Checkbox
                label={t("permissionModerate")}
                checked={values.read && values.moderate}
                disabled={!values.read}
                onChange={(event) => setValues({ ...values, moderate: event.target.checked })}
              />
              {grantingRead && (
                <Checkbox
                  label={t("historyAccess")}
                  checked={values.history}
                  onChange={(event) => setValues({ ...values, history: event.target.checked })}
                />
              )}
              <div className="page-actions">
                <Button
                  type="submit"
                  disabled={!!grantingRead && !values.history}
                  isLoading={actions.isPending}
                >
                  {t("saveEdit")}
                </Button>
              </div>
            </>
          )}
        </form>
      )}
      {actions.isError && <ErrorState error={actions.error} />}
    </Dialog>
  );
}
