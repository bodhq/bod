import type { UserRead } from "@bod/api-client/types.gen";
import type { ComponentType } from "react";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useRoleLabel } from "../../auth/roles";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { RowActions } from "../../ui/actions/RowActions";
import { Avatar } from "../../ui/feedback/Avatar";
import { Badge } from "../../ui/feedback/Badge";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueText } from "../../ui/layout/ValueText";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

export function AccountRow({
  account,
  model,
  onEdit,
  onRoles,
}: {
  account: UserRead | null;
  model: ReturnType<typeof useAccessManagement>;
  onEdit: (account: UserRead) => void;
  onRoles: (account: UserRead) => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const roleLabel = useRoleLabel();
  const Actions = useExtension<ComponentType<{ account: UserRead }>>("access.account-actions");
  const { rolesQuery, canManageRoles, updateAccount, resetPassword, deleteAccount } = model;
  const busy = updateAccount.isPending || resetPassword.isPending || deleteAccount.isPending;
  if (!account) return <RecordRow pending />;
  const name =
    account.display_name ||
    [account.first_name, account.last_name].filter(Boolean).join(" ") ||
    account.username;
  return (
    <RecordRow
      title={
        <span className="flex items-center gap-3">
          <Avatar name={name} src={account.avatar_url} />
          <span className="ui-stack gap-1">
            <span>{name}</span>
            {name !== account.username && (
              <ValueText className="text-sm font-normal text-(--color-muted-foreground)">
                {account.username}
              </ValueText>
            )}
          </span>
        </span>
      }
      metadata={
        <>
          <Badge kind="status" tone={account.is_active ? "success" : "neutral"}>
            {t(account.is_active ? "access.active" : "access.inactive")}
          </Badge>
          {account.must_change_password && (
            <Badge kind="status" tone="warning">
              {t("access.passwordRequired")}
            </Badge>
          )}
          {account.roles?.length ? (
            account.roles.map((code) => (
              <Badge key={code} kind="role">
                {rolesQuery.data?.find((role) => role.code === code)?.name ?? roleLabel(code)}
              </Badge>
            ))
          ) : (
            <Badge kind="status" tone="warning">
              {t("access.noRole")}
            </Badge>
          )}
        </>
      }
      actions={
        <div className="page-actions">
          {Actions && <Actions account={account} />}
          <RowActions
            label={name}
            primary={{
              label: t("access.editProfile"),
              disabled: busy,
              onClick: () => onEdit(account),
            }}
            actions={[
              ...(canManageRoles
                ? [
                    {
                      label: t("access.assignRoles"),
                      disabled: busy,
                      onClick: () => onRoles(account),
                    },
                  ]
                : []),
              {
                label: t("access.resetPassword"),
                tone: "warning",
                disabled: busy,
                onClick: () =>
                  confirm({
                    title: t("access.resetPasswordTitle", { username: account.username }),
                    description: t("access.resetPasswordDescription"),
                    tone: "warning",
                    confirmLabel: t("access.issuePassword"),
                    onConfirm: () => resetPassword.mutateAsync(account),
                  }),
              },
              {
                label: t(account.is_active ? "access.deactivate" : "access.activate"),
                tone: account.is_active ? "warning" : "success",
                disabled: busy,
                onClick: () =>
                  confirm({
                    title: t(
                      account.is_active ? "access.deactivateTitle" : "access.activateTitle",
                      { name },
                    ),
                    description: t(
                      account.is_active ? "access.deactivateHint" : "access.activateHint",
                    ),
                    confirmLabel: t(account.is_active ? "access.deactivate" : "access.activate"),
                    tone: account.is_active ? "warning" : "success",
                    onConfirm: () =>
                      updateAccount.mutateAsync({
                        account,
                        patch: { is_active: !account.is_active },
                      }),
                  }),
              },
              {
                label: t("access.delete"),
                tone: "danger",
                disabled: busy,
                onClick: () =>
                  confirm({
                    title: t("access.deleteAccountTitle"),
                    description: t("access.deleteAccountDescription", {
                      username: account.username,
                    }),
                    confirmLabel: t("access.delete"),
                    destructive: true,
                    onConfirm: () => deleteAccount.mutateAsync(account),
                  }),
              },
            ]}
          />
        </div>
      }
    >
      {account.email && <p>{account.email}</p>}
    </RecordRow>
  );
}
