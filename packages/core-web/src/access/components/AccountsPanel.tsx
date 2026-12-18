import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { Pagination } from "../../ui/navigation/Pagination";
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
    accountsOffset,
    setAccountsOffset,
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
    <div className="ui-stack">
      <IssuedCredentials
        accounts={issuedAccounts.map(({ user, temporary_password }) => ({
          username: user.username,
          password: temporary_password,
        }))}
        onDismiss={dismissIssuedAccounts}
      />
      <Panel as="div" className="ui-stack gap-3">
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
            ) : undefined
          }
          actions={
            focused ? (
              <NavigationButton size="default" onClick={model.showAllAccounts}>
                {t("access.showAllAccounts")}
              </NavigationButton>
            ) : (
              <AccountCreation model={model} />
            )
          }
        />
        {!!issuedAccounts.length && (
          <p className="text-sm text-(--color-muted-foreground)">{t("access.credentialsFirst")}</p>
        )}
        {!focused && (
          <div className="ui-form-grid gap-2" data-layout="filters">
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
          </div>
        )}
        {!focused && filtering && (
          <div className="page-actions">
            <NavigationButton
              size="default"
              onClick={() => {
                setAccountsSearch("");
                setAccountsFilter({ status: "all", role: "" });
                setAccountsOffset(0);
              }}
            >
              {t("access.clearFilters")}
            </NavigationButton>
          </div>
        )}
        <AsyncList
          state={queryContent(accountsQuery, () => accounts)}
          onRetry={() => accountsQuery.refetch()}
          label={t("access.accountsPagination")}
          className="ui-plain-list"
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
        {!focused && (
          <Pagination
            label={t("access.accountsPagination")}
            offset={accountsOffset}
            count={accounts.length}
            total={accountsQuery.data?.total}
            pending={accountsQuery.isFetching}
            onChange={setAccountsOffset}
          />
        )}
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
    </div>
  );
}
