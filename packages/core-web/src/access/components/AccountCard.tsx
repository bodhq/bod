import type { UserRead } from "@bod/api-client/types.gen";
import type { ComponentType } from "react";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { Button } from "../../ui/actions/Button";
import { Badge, BadgeGroup } from "../../ui/feedback/Badge";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Checkbox } from "../../ui/forms/Checkbox";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { Panel } from "../../ui/layout/Panel";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

export function AccountCard({
  account,
  model,
  onEdit,
}: {
  account: UserRead | null;
  model: ReturnType<typeof useAccessManagement>;
  onEdit: (account: UserRead) => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const Actions = useExtension<ComponentType<{ account: UserRead }>>("access.account-actions");
  const { rolesQuery, canManageRoles, updateAccount, resetPassword, deleteAccount } = model;
  const busy = updateAccount.isPending || resetPassword.isPending || deleteAccount.isPending;
  return (
    <Panel
      as="article"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <h3 className="font-semibold wrap-anywhere">
          {account ? (
            account.display_name ||
            [account.first_name, account.last_name].filter(Boolean).join(" ") ||
            account.username
          ) : (
            <Skeleton />
          )}
        </h3>
        <p className="mt-1 text-sm text-(--color-muted-foreground) wrap-anywhere">
          {account?.username ?? <Skeleton />}
        </p>
        {account?.email && <p className="text-sm wrap-anywhere">{account.email}</p>}
        <BadgeGroup className="mt-2">
          {account ? (
            <>
              <Badge tone={account.is_active ? "success" : "neutral"}>
                {account.is_active ? t("access.active") : t("access.inactive")}
              </Badge>
              {account.must_change_password && (
                <Badge tone="warning">{t("access.passwordRequired")}</Badge>
              )}
              {account.roles?.length ? (
                account.roles.map((code) => (
                  <Badge key={code}>
                    {rolesQuery.data?.find((role) => role.code === code)?.name ?? code}
                  </Badge>
                ))
              ) : (
                <Badge>{t("access.noRole")}</Badge>
              )}
            </>
          ) : (
            <Skeleton variant="badge" />
          )}
        </BadgeGroup>
      </div>
      {account && (
        <div className="flex flex-wrap gap-2">
          {Actions && <Actions account={account} />}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onEdit(account)}>
            {t("access.editProfile")}
          </Button>
          <details>
            <DisclosureSummary tabIndex={0} className="min-h-11 cursor-pointer py-3 text-sm">
              {t("access.moreActions")}
            </DisclosureSummary>
            <div className="flex flex-wrap gap-2 py-2">
              {rolesQuery.data && canManageRoles && (
                <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <legend className="sr-only">
                    {t("access.accountRoles", { username: account.username })}
                  </legend>
                  {rolesQuery.data.map((role) => (
                    <label key={role.code} className="checkbox-field">
                      <Checkbox
                        checked={account.roles?.includes(role.code) ?? false}
                        disabled={busy}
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
                variant="secondary"
                tone="warning"
                onClick={() =>
                  confirm({
                    title: t("access.resetPasswordTitle", { username: account.username }),
                    description: t("access.resetPasswordDescription"),
                    tone: "warning",
                    confirmLabel: t("access.issuePassword"),
                    onConfirm: () => resetPassword.mutateAsync(account),
                  })
                }
                disabled={busy}
                isLoading={resetPassword.isPending && resetPassword.variables?.id === account.id}
              >
                {t("access.resetPassword")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                tone={account.is_active ? "danger" : "success"}
                isLoading={
                  updateAccount.isPending &&
                  updateAccount.variables?.account.id === account.id &&
                  updateAccount.variables.patch.is_active !== undefined
                }
                onClick={() =>
                  updateAccount.mutate({ account, patch: { is_active: !account.is_active } })
                }
                disabled={busy}
              >
                {account.is_active ? t("access.deactivate") : t("access.activate")}
              </Button>
              <Button
                tone="danger"
                size="sm"
                variant="secondary"
                onClick={() =>
                  confirm({
                    title: t("access.deleteAccountTitle"),
                    description: t("access.deleteAccountDescription", {
                      username: account.username,
                    }),
                    confirmLabel: t("access.delete"),
                    destructive: true,
                    onConfirm: () => deleteAccount.mutateAsync(account),
                  })
                }
                disabled={busy}
                isLoading={deleteAccount.isPending && deleteAccount.variables?.id === account.id}
              >
                {t("access.delete")}
              </Button>
            </div>
          </details>
        </div>
      )}
    </Panel>
  );
}
