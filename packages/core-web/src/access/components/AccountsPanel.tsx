import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { Stack, SupportingText } from "../../ui/layout/Flow";
import { Panel, PanelHeader, PanelToolbar } from "../../ui/layout/Panel";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { AccountCreation } from "./AccountCreation";
import { AccountProfileDialog } from "./AccountProfileDialog";
import { AccountRolesDialog } from "./AccountRolesDialog";
import { AccountRow } from "./AccountRow";
import { IssuedCredentials } from "./IssuedCredentials";

export function AccountsPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [assigning, setAssigning] = useState<UserRead | null>(null);
  const [editing, setEditing] = useState<UserRead | null>(null);
  const {
    accountsSearch,
    setAccountsSearch,
    issuedAccounts,
    dismissIssuedAccounts,
    accountsQuery,
    accountsFilter,
    setAccountsFilter,
  } = model;
  const accounts = accountsQuery.data?.items ?? [];
  const focused = !!model.focusedAccount;
  const filtering =
    focused || !!accountsSearch.trim() || accountsFilter.status !== "all" || !!accountsFilter.role;
  return (
    <Stack>
      <IssuedCredentials
        accounts={issuedAccounts.map((item) =>
          "activation_code" in item
            ? {
                username: item.user.username,
                activationCode: item.activation_code,
                expiresAt: item.expires_at,
              }
            : { username: item.user.username, password: item.temporary_password },
        )}
        onDismiss={dismissIssuedAccounts}
      />
      <Panel as="div" stack="compact">
        <PanelHeader
          title={t("access.searchTitle")}
          description={
            accountsQuery.isSuccess ? (
              <span role="status">
                {filtering
                  ? t("access.foundAccounts", {
                      count: accountsQuery.data?.total ?? accounts.length,
                    })
                  : t("access.pageAccounts", { count: accounts.length })}
              </span>
            ) : accountsQuery.isPending ? (
              <Skeleton variant="value" />
            ) : undefined
          }
          actions={
            focused ? (
              <NavigationButton size="default" onClick={model.showAllAccounts}>
                {t("access.showAllAccounts")}
              </NavigationButton>
            ) : undefined
          }
        />
        {!!issuedAccounts.length && <SupportingText>{t("access.credentialsFirst")}</SupportingText>}
        {!focused && (
          <PanelToolbar align="end" actions={<AccountCreation model={model} />}>
            <Input
              type="search"
              aria-label={t("access.search")}
              value={accountsSearch}
              onChange={(event) => setAccountsSearch(event.target.value)}
              placeholder={t("access.searchPlaceholder")}
            />

            <div className="ui-field">
              <ChoiceGroup
                variant="filter"
                label={t("access.status")}
                value={accountsFilter.status}
                onChange={(status) => setAccountsFilter({ ...accountsFilter, status })}
                options={[
                  { value: "all", label: t("access.all") },
                  { value: "active", label: t("access.active") },
                  { value: "inactive", label: t("access.inactive") },
                ]}
              />
            </div>

            <Select
              aria-label={t("access.accountRole")}
              value={accountsFilter.role}
              onValueChange={(value) => setAccountsFilter({ ...accountsFilter, role: value })}
            >
              <option value="">{t("access.allRoles")}</option>
              <option value="none">{t("access.noRole")}</option>
              {[
                ...new Set([
                  ...(model.accountRolesQuery.data ?? []).map((role) => role.code),
                  ...(accountsQuery.data?.items ?? []).flatMap((account) => account.roles ?? []),
                ]),
              ]
                .sort()
                .map((code) => (
                  <option key={code} value={code}>
                    {model.accountRolesQuery.data?.find((role) => role.code === code)?.name ?? code}
                  </option>
                ))}
            </Select>
          </PanelToolbar>
        )}
        {!focused && filtering && (
          <div className="page-actions">
            <NavigationButton
              size="default"
              onClick={() => {
                setAccountsSearch("");
                setAccountsFilter({ status: "all", role: "" });
              }}
            >
              {t("access.clearFilters")}
            </NavigationButton>
          </div>
        )}
        <AsyncList
          state={queryContent(accountsQuery, () => accounts)}
          onRetry={() => accountsQuery.refetch()}
          label={t("access.accounts")}
          className="ui-flat-list account-directory"
          empty={
            <EmptyState
              title={filtering ? t("access.noMatchingAccounts") : t("access.noAccounts")}
            />
          }
          getKey={(account) => account.id}
        >
          {(item) => (
            <AccountRow
              account={item.status === "ready" ? item.data : null}
              model={model}
              onEdit={setEditing}
              onRoles={setAssigning}
            />
          )}
        </AsyncList>
        {!focused && <LoadMore {...accountsQuery.continuation} />}
      </Panel>
      {assigning && (
        <AccountRolesDialog
          key={assigning.id}
          account={assigning}
          model={model}
          onClose={() => setAssigning(null)}
        />
      )}
      {editing && (
        <AccountProfileDialog
          key={editing.id}
          account={editing}
          model={model}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}
