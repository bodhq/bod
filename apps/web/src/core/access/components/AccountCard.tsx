"use client";
import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { Button, ButtonLink } from "@/core/ui/actions/Button";
import { Badge } from "@/core/ui/feedback/Badge";
import { Checkbox } from "@/core/ui/forms/Checkbox";
import { Panel } from "@/core/ui/layout/Panel";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";

export function AccountCard({
  account,
  model,
  onEdit,
}: {
  account: UserRead;
  model: ReturnType<typeof useAccessManagement>;
  onEdit: (account: UserRead) => void;
}) {
  const confirm = useConfirm();
  const { rolesQuery, canManageRoles, updateAccount, resetPassword, deleteAccount } = model;
  return (
    <Panel
      as="article"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold wrap-anywhere">
            {account.display_name ||
              [account.first_name, account.last_name].filter(Boolean).join(" ") ||
              account.username}
          </h3>
          <Badge tone={account.is_active ? "success" : "neutral"}>
            {account.is_active ? "Aktivní" : "Neaktivní"}
          </Badge>
          {account.must_change_password && <Badge tone="warning">Čeká na změnu hesla</Badge>}
        </div>
        <p className="mt-1 text-sm text-(--color-muted-foreground) wrap-anywhere">
          {account.username}
          {account.email ? `, ${account.email}` : ""}
        </p>
        <p className="mt-2 text-sm wrap-anywhere">
          {account.roles?.length
            ? account.roles
                .map((code) => rolesQuery.data?.find((role) => role.code === code)?.name ?? code)
                .join(", ")
            : "Bez přiřazené role"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {account.roles?.includes("student") && (
          <ButtonLink
            href={`/app/school?evidence=parent_students&zak=${encodeURIComponent(account.id)}`}
            variant="ghost"
          >
            Rodina a školní zařazení
          </ButtonLink>
        )}
        <Button variant="outline" size="sm" onClick={() => onEdit(account)}>
          Upravit profil
        </Button>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm">
            Oprávnění a další úkony
          </summary>
          <div className="flex flex-wrap gap-2 py-2">
            {rolesQuery.data && canManageRoles && (
              <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <legend className="sr-only">Role účtu {account.username}</legend>
                {rolesQuery.data.map((role) => (
                  <label key={role.code} className="checkbox-field">
                    <Checkbox
                      checked={account.roles?.includes(role.code) ?? false}
                      disabled={updateAccount.isPending}
                      onChange={(event) => {
                        const nextRoles = new Set(account.roles ?? []);
                        if (event.target.checked) nextRoles.add(role.code);
                        else nextRoles.delete(role.code);
                        updateAccount.mutate({
                          account,
                          patch: { role_codes: [...nextRoles] },
                        });
                      }}
                    />
                    {role.name}
                  </label>
                ))}
              </fieldset>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                confirm({
                  title: `Obnovit heslo: ${account.username}?`,
                  description:
                    "Původní heslo přestane platit. Nové dočasné heslo bude nutné předat uživateli.",
                  confirmLabel: "Vytvořit dočasné heslo",
                  onConfirm: () => resetPassword.mutateAsync(account),
                })
              }
              disabled={resetPassword.isPending}
            >
              Resetovat heslo
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                updateAccount.mutate({ account, patch: { is_active: !account.is_active } })
              }
              disabled={updateAccount.isPending}
            >
              {account.is_active ? "Deaktivovat" : "Aktivovat"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                confirm({
                  title: "Odstranit účet?",
                  description: `Opravdu chcete odstranit účet ${account.username}?`,
                  confirmLabel: "Odstranit",
                  destructive: true,
                  onConfirm: () => deleteAccount.mutateAsync(account),
                })
              }
              disabled={deleteAccount.isPending}
            >
              Odstranit
            </Button>
          </div>
        </details>
      </div>
    </Panel>
  );
}
