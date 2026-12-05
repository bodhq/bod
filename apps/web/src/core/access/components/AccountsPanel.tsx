"use client";
import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { Button } from "@/core/ui/actions/Button";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { toast } from "@/core/ui/feedback/toast";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { Input } from "@/core/ui/forms/Input";
import { Select } from "@/core/ui/forms/Select";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { Pagination } from "@/core/ui/navigation/Pagination";

import { AccountCard } from "./AccountCard";
import { AccountCreation } from "./AccountCreation";
import { AccountProfileDialog } from "./AccountProfileDialog";

function downloadCredentialsCsv(rows: { username: string; password: string }[]) {
  const csvEscape = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const csv = [
    "Uživatelské jméno;Dočasné heslo",
    ...rows.map((row) => `${csvEscape(row.username)};${csvEscape(row.password)}`),
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "prihlasovaci-udaje.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
export function AccountsPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const [editing, setEditing] = useState<UserRead | null>(null);
  const {
    accountsOffset,
    setAccountsOffset,
    accountsSearch,
    setAccountsSearch,
    temporaryPassword,
    setTemporaryPassword,
    batchIssuedAccounts,
    setBatchIssuedAccounts,
    accountsQuery,
    accountsFilter,
    setAccountsFilter,
  } = model;
  const accounts = accountsQuery.data?.items ?? [];
  const filtering =
    !!accountsSearch.trim() || accountsFilter.status !== "all" || !!accountsFilter.role;
  return (
    <div className="ui-stack">
      <Panel as="div" padded={false} className="ui-stack p-4">
        <PanelHeader
          title="Vyhledat nebo založit účet"
          description="Nastavte filtry a vytvořte jeden nebo více účtů."
        />
        <Input
          type="search"
          label="Hledat účet"
          value={accountsSearch}
          onChange={(event) => setAccountsSearch(event.target.value)}
          placeholder="Jméno nebo přihlašovací jméno…"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="access-choice-filter">
            <p className="text-sm font-medium">Stav účtu</p>
            <ChoiceGroup
              label="Stav účtu"
              value={accountsFilter.status}
              onChange={(status) => setAccountsFilter({ ...accountsFilter, status })}
              options={[
                { value: "all", label: "Všechny" },
                { value: "active", label: "Aktivní" },
                { value: "inactive", label: "Neaktivní" },
              ]}
            />
          </div>
          <Select
            label="Role účtu"
            value={accountsFilter.role}
            onChange={(event) => setAccountsFilter({ ...accountsFilter, role: event.target.value })}
          >
            <option value="">Všechny role</option>
            <option value="none">Bez přiřazené role</option>
            {[
              ...new Set([
                ...(model.rolesQuery.data ?? []).map((role) => role.code),
                ...(accountsQuery.data?.items ?? []).flatMap((account) => account.roles ?? []),
              ]),
            ]
              .sort()
              .map((code) => (
                <option key={code} value={code}>
                  {model.rolesQuery.data?.find((role) => role.code === code)?.name ?? code}
                </option>
              ))}
          </Select>
        </div>
        {filtering && (
          <Button
            variant="ghost"
            onClick={() => {
              setAccountsSearch("");
              setAccountsFilter({ status: "all", role: "" });
              setAccountsOffset(0);
            }}
          >
            Zrušit filtry
          </Button>
        )}
        <AccountCreation model={model} />
      </Panel>
      {temporaryPassword && (
        <Panel as="div" padded={false} className="p-4" role="status">
          <p className="text-sm font-semibold">
            Dočasné heslo pro {model.temporaryPasswordAccount} (zobrazí se pouze nyní)
          </p>
          <code className="mt-2 block break-all text-sm">{temporaryPassword}</code>
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(temporaryPassword);
                toast.success("Heslo zkopírováno.");
              } catch {
                toast.error("Heslo se nepodařilo zkopírovat. Označte jej a zkopírujte ručně.");
              }
            }}
          >
            Kopírovat
          </Button>
          <Button
            className="ml-2 mt-3"
            size="sm"
            variant="outline"
            onClick={() =>
              downloadCredentialsCsv([
                { username: model.temporaryPasswordAccount ?? "", password: temporaryPassword },
              ])
            }
          >
            Stáhnout CSV
          </Button>
          <Button
            className="ml-2 mt-3"
            size="sm"
            variant="ghost"
            onClick={() => setTemporaryPassword(null)}
          >
            Skrýt
          </Button>
        </Panel>
      )}
      {batchIssuedAccounts.length > 0 && (
        <Panel as="div" padded={false} className="space-y-3 p-4" role="status">
          <p className="text-sm font-semibold">
            Nové dočasné přihlašovací údaje (zobrazí se pouze nyní)
          </p>
          <ul className="space-y-2">
            {batchIssuedAccounts.map(({ user: issuedUser, temporary_password: password }) => (
              <li
                key={issuedUser.id}
                className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm"
              >
                <span>{issuedUser.username}</span>
                <code className="break-all">{password}</code>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              downloadCredentialsCsv(
                batchIssuedAccounts.map(({ user: issuedUser, temporary_password: password }) => ({
                  username: issuedUser.username,
                  password,
                })),
              )
            }
          >
            Stáhnout přístupy jako CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setBatchIssuedAccounts([])}>
            Skrýt
          </Button>
        </Panel>
      )}
      {accountsQuery.isSuccess && (
        <p role="status" className="text-sm text-(--color-muted-foreground)">
          {filtering
            ? `Nalezené účty: ${accountsQuery.data?.total ?? accounts.length}`
            : `Účty na této stránce: ${accounts.length}`}
        </p>
      )}
      {accountsQuery.isLoading ? (
        <p className="text-sm text-(--color-muted-foreground)">Načítám účty…</p>
      ) : accountsQuery.isError ? (
        <ErrorState error={accountsQuery.error} />
      ) : (
        <div className="access-account-grid">
          {accounts.map((account) => (
            <AccountCard key={account.id} account={account} model={model} onEdit={setEditing} />
          ))}
        </div>
      )}
      {accountsQuery.isSuccess && !accounts.length && (
        <EmptyState
          title={filtering ? "Žádný účet neodpovídá filtrům" : "Na této stránce nejsou žádné účty"}
        />
      )}
      {
        <Pagination
          label="Stránkování účtů"
          offset={accountsOffset}
          count={accounts.length}
          total={accountsQuery.data?.total}
          pending={accountsQuery.isFetching}
          onChange={setAccountsOffset}
        />
      }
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
