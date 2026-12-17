import type { InvitationRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  recordQueries,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { registryQueries } from "../../api";
import { Invitation } from "../components/IssueAccounts";

export function IssuedAccess() {
  const { t } = useTranslation("school");
  const [tab, choose] = useState<"invitations" | "batches">("invitations");
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("people.issuance")} />
      <ChoiceGroup
        variant="filter"
        label={t("people.issuance")}
        value={tab}
        onChange={choose}
        options={[
          { value: "invitations", label: t("people.invitations") },
          { value: "batches", label: t("people.batches") },
        ]}
      />
      {tab === "invitations" ? <Invitations /> : <Batches />}
    </Panel>
  );
}
function Invitations() {
  const { t } = useTranslation("school");
  const [offset, page] = useState(0);
  const [q, setQ] = useState("");
  const [status, choose] = useState<InvitationRead["status"]>("pending");
  const list = useQuery(registryQueries.invitations(q.trim(), status, offset));
  const [selected, open] = useState("");
  const namesAllowed = usePermissions()("users.manage");
  const directory = useQuery({
    ...recordQueries.directory(),
    enabled: namesAllowed && !!list.data?.length,
    staleTime: 60000,
  });
  const accounts = new Map(
    namesAllowed
      ? directory.data?.map((user) => [
          user.id,
          {
            name: user.display_name || [user.first_name, user.last_name].filter(Boolean).join(" "),
            username: user.username,
          },
        ])
      : [],
  );
  return (
    <>
      <Input
        type="search"
        maxLength={150}
        label={t("people.query")}
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
          page(0);
          open("");
        }}
      />
      <ChoiceGroup
        label={t("people.status")}
        value={status}
        onChange={(value) => {
          choose(value);
          page(0);
          open("");
        }}
        options={(["pending", "used", "expired", "revoked"] as const).map((value) => ({
          value,
          label: t(`people.${value}` as const),
        }))}
      />
      {namesAllowed && !!list.data?.length && directory.error && (
        <ErrorState error={directory.error} onRetry={directory.refetch} />
      )}
      {list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.isPending ? (
        <LoadingState />
      ) : !list.data.length ? (
        <EmptyState title={t("people.none")} />
      ) : (
        <ul className="ui-plain-list">
          {list.data.map((item) => (
            <InvitationRow
              key={item.id}
              item={item}
              account={accounts.get(item.account_id)}
              active={selected === item.id}
              toggle={() => open(selected === item.id ? "" : item.id)}
            />
          ))}
        </ul>
      )}
      <Pagination
        count={list.data?.length ?? 0}
        offset={offset}
        pageSize={20}
        pending={list.isFetching}
        onChange={(next) => {
          page(next);
          open("");
        }}
      />
    </>
  );
}
function InvitationRow({
  item,
  account,
  active,
  toggle,
}: {
  item: InvitationRead;
  account?: { name: string; username: string };
  active: boolean;
  toggle: () => void;
}) {
  const { t } = useTranslation("school");
  return (
    <RecordRow
      title={
        account
          ? account.name || t("people.handle", { username: account.username })
          : t("people.accountRef", { id: item.account_id.slice(-8) })
      }
      actions={
        item.status === "pending" &&
        !active && (
          <Button variant="secondary" onClick={toggle}>
            {t("registry.invitation")}
          </Button>
        )
      }
    >
      <ValueGroup>
        {account?.name && (
          <ValueText>{t("people.handle", { username: account.username })}</ValueText>
        )}
        <ValueText>
          {t(item.delivery_method === "handoff" ? "people.handoff" : "people.mail")}
        </ValueText>
        {!active && <DateText label={t("people.expires")} value={item.expires_at} includeTime />}
      </ValueGroup>
      {active && <Invitation id={item.id} onClose={toggle} />}
    </RecordRow>
  );
}
function Batches() {
  const { t } = useTranslation("school");
  const [offset, page] = useState(0);
  const query = useQuery(registryQueries.batches(offset));
  return (
    <>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.isPending ? (
        <LoadingState />
      ) : !query.data.length ? (
        <EmptyState title={t("people.none")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((row) => (
            <RecordRow key={row.command_id} title={<DateText value={row.created_at} includeTime />}>
              {t("people.batch", {
                created: row.created_count,
                invited: row.invited_count,
                total: row.account_ids.length,
              })}
            </RecordRow>
          ))}
        </ul>
      )}
      <Pagination
        count={query.data?.length ?? 0}
        pageSize={20}
        offset={offset}
        pending={query.isFetching}
        onChange={page}
      />
    </>
  );
}
