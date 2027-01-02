import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { useRoleLabel } from "../../auth/roles";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { RowActions } from "../../ui/actions/RowActions";
import { Badge, BadgeGroup } from "../../ui/feedback/Badge";
import { RecordRow } from "../../ui/layout/RecordRow";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { AccountPreview } from "./AccountPreview";
import { RecoverAccessDialog } from "./RecoverAccessDialog";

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
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const actor = useAuthUser();
  const confirm = useConfirm();
  const roleLabel = useRoleLabel();
  const Actions = useExtension("access.account-actions");
  const {
    accountRolesQuery: rolesQuery,
    canManageRoles,
    canAssignRoles,
    updateAccount,
    resetPassword,
    deleteAccount,
  } = model;
  const busy = updateAccount.isPending || resetPassword.isPending || deleteAccount.isPending;
  if (!account) return <RecordRow pending />;
  const name =
    account.display_name ||
    [account.first_name, account.last_name].filter(Boolean).join(" ") ||
    account.username;
  const roles = account.roles?.map((code) => ({
    code,
    name: rolesQuery.data?.find((role) => role.code === code)?.name ?? roleLabel(code),
  }));
  return (
    <>
      <RecordRow
        actions={
          <>
            {Actions && <Actions account={account} />}
            <RowActions
              label={name}
              primary={{
                label: t("access.editProfile"),
                disabled: busy,
                onClick: () => onEdit(account),
              }}
              actions={[
                ...(canManageRoles || canAssignRoles
                  ? [
                      {
                        label: t("access.assignRoles"),
                        disabled: busy,
                        onClick: () => onRoles(account),
                      },
                    ]
                  : []),
                ...(actor?.active_role === "admin" && actor.id !== account.id && account.is_active
                  ? [
                      {
                        label: t("methods.recover"),
                        tone: "danger" as const,
                        disabled: busy,
                        onClick: () => setOpen(true),
                      },
                    ]
                  : []),
                {
                  label: t(account.activation_pending ? "access.reissue" : "access.resetPassword"),
                  tone: "warning",
                  disabled: busy,
                  onClick: () =>
                    confirm({
                      title: t(
                        account.activation_pending
                          ? "access.reissueTitle"
                          : "access.resetPasswordTitle",
                        { username: account.username },
                      ),
                      description: t(
                        account.activation_pending
                          ? "access.reissueDescription"
                          : "access.resetPasswordDescription",
                      ),
                      tone: "warning",
                      confirmLabel: t(
                        account.activation_pending ? "access.reissue" : "access.issuePassword",
                      ),
                      onConfirm: () => resetPassword.mutateAsync(account),
                    }),
                },
                ...(account.activation_pending
                  ? []
                  : [
                      {
                        label: t(account.is_active ? "access.deactivate" : "access.activate"),
                        tone: account.is_active ? ("warning" as const) : ("success" as const),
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
                            confirmLabel: t(
                              account.is_active ? "access.deactivate" : "access.activate",
                            ),
                            tone: account.is_active ? ("warning" as const) : ("success" as const),
                            feedback: "saved",
                            onConfirm: () =>
                              updateAccount.mutateAsync({
                                account,
                                patch: { is_active: !account.is_active },
                              }),
                          }),
                      },
                    ]),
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
          </>
        }
      >
        <div className="ui-identity-row">
          <AccountPreview
            account={account}
            name={name}
            roles={roles?.map((role) => role.name).join(", ")}
            onRoles={canManageRoles || canAssignRoles ? () => onRoles(account) : undefined}
            busy={busy}
          />
          <BadgeGroup>
            {roles?.length ? (
              roles.map(({ code, name }) => (
                <Badge key={code} kind="role">
                  {name}
                </Badge>
              ))
            ) : (
              <Badge kind="status" tone="warning">
                {t("access.noRole")}
              </Badge>
            )}
            {!account.is_active && !account.activation_pending && (
              <Badge kind="status" tone="neutral">
                {t("access.inactive")}
              </Badge>
            )}
            {(account.must_change_password || account.activation_pending) && (
              <Badge kind="status" tone="warning">
                {t(
                  account.activation_pending
                    ? "access.pendingActivation"
                    : "access.passwordRequired",
                )}
              </Badge>
            )}
          </BadgeGroup>
        </div>
      </RecordRow>
      {open && <RecoverAccessDialog account={account} onClose={() => setOpen(false)} />}
    </>
  );
}
