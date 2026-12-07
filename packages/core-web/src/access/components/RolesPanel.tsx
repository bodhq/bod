import type { ComponentType } from "react";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useId, useState } from "react";

import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { Button } from "../../ui/actions/Button";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { PermissionOption } from "./PermissionOption";
import { RoleCard } from "./RoleCard";

export function RolesPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const formId = useId();
  const [creating, setCreating] = useState(false);
  const contexts = useExtension<{ value: string; label: string }[]>("access.role-contexts") ?? [];
  const defaults = useExtension<string[]>("access.default-roles") ?? [];
  const Help =
    useExtension<ComponentType<{ context: string; permissions: string[] }>>("access.role-help");
  const {
    roleCode,
    setRoleCode,
    roleName,
    setRoleName,
    roleDescription,
    setRoleDescription,
    roleContext,
    setRoleContext,
    rolePermissions,
    setRolePermissions,
    editingRole,
    setEditingRole,
    rolesQuery,
    permissionsQuery,
    saveRole,
    deleteRole,
    beginEditRole,
    roleDirty: dirty,
    roleFormUnavailable: unavailable,
  } = model;
  function reset() {
    setCreating(false);
    setEditingRole(null);
    setRoleCode("");
    setRoleName("");
    setRoleDescription("");
    setRolePermissions([]);
    setRoleContext("");
  }
  function close() {
    if (saveRole.isPending) return;
    if (!dirty) {
      reset();
      return;
    }
    confirm({
      title: t("records.discardTitle"),
      description: t("records.discardDescription"),
      confirmLabel: t("records.discardAction"),
      destructive: true,
      onConfirm: reset,
    });
  }
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title={t("access.roles")}
          description={t("access.rolesDescription")}
          actions={
            <Button
              onClick={() => {
                reset();
                setCreating(true);
              }}
            >
              {t("access.newRole")}
            </Button>
          }
        />
      </Panel>
      {(creating || editingRole) && (
        <Dialog
          open
          title={editingRole ? t("access.editRole", { code: editingRole }) : t("access.newRole")}
          onClose={close}
          busy={saveRole.isPending}
          size="wide"
        >
          <form
            id={formId}
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (!unavailable && !saveRole.isPending)
                saveRole.mutate(undefined, { onSuccess: () => setCreating(false) });
            }}
          >
            {!editingRole && (
              <Input
                disabled={saveRole.isPending}
                label={t("access.roleCode")}
                description={t("access.codeDescription")}
                value={roleCode}
                onChange={(event) => setRoleCode(event.target.value)}
                required
                pattern={"[a-z][a-z0-9_\\-]*"}
                maxLength={64}
              />
            )}
            <Input
              disabled={saveRole.isPending}
              label={t("access.roleName")}
              value={roleName}
              onChange={(event) => setRoleName(event.target.value)}
              required
              maxLength={100}
            />
            <Input
              disabled={saveRole.isPending}
              label={t("access.description")}
              value={roleDescription}
              onChange={(event) => setRoleDescription(event.target.value)}
              maxLength={255}
            />
            {contexts.length > 0 && (
              <div className="ui-field">
                <p className="text-sm font-medium">{t("access.roleContext")}</p>
                <ChoiceGroup
                  label={t("access.roleContext")}
                  value={roleContext}
                  disabled={
                    saveRole.isPending || ["admin", ...defaults].includes(editingRole ?? "")
                  }
                  onChange={(value) => setRoleContext(value as typeof roleContext)}
                  options={[{ value: "", label: t("access.operationalRole") }, ...contexts]}
                />
              </div>
            )}
            {Help && <Help context={roleContext} permissions={rolePermissions} />}
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t("access.permissions")}</legend>
              <AsyncList
                state={queryContent(permissionsQuery)}
                onRetry={() => permissionsQuery.refetch()}
                label={t("access.permissions")}
                className="ui-plain-list grid gap-2 sm:grid-cols-2"
                empty={<EmptyState title={t("access.noPermissions")} />}
                getKey={(permission) => permission.code}
                loadingCount={6}
              >
                {(value) => (
                  <li>
                    <PermissionOption
                      value={value}
                      selected={rolePermissions}
                      disabled={saveRole.isPending || unavailable}
                      onChange={(code, checked) =>
                        setRolePermissions((current) =>
                          checked ? [...current, code] : current.filter((item) => item !== code),
                        )
                      }
                    />
                  </li>
                )}
              </AsyncList>
            </fieldset>
            <FormActions
              form={formId}
              onCancel={close}
              dirty={dirty}
              pending={saveRole.isPending}
              disabled={unavailable}
              submitLabel={t("access.saveRole")}
            />
          </form>
        </Dialog>
      )}
      <AsyncList
        state={queryContent(rolesQuery)}
        onRetry={() => rolesQuery.refetch()}
        label={t("access.roles")}
        className="access-role-list ui-plain-list"
        empty={<EmptyState title={t("access.noRoles")} />}
        getKey={(role) => role.code}
      >
        {(value) => (
          <li>
            <RoleCard
              value={value}
              onEdit={(role) => {
                if (dirty)
                  confirm({
                    title: t("records.discardTitle"),
                    description: t("records.discardDescription"),
                    confirmLabel: t("records.discardAction"),
                    destructive: true,
                    onConfirm: () => beginEditRole(role),
                  });
                else beginEditRole(role);
              }}
              onDelete={(role) =>
                confirm({
                  title: t("access.deleteRoleTitle"),
                  description: t("access.deleteRoleDescription", { name: role.name }),
                  confirmLabel: t("access.delete"),
                  destructive: true,
                  onConfirm: () => deleteRole.mutateAsync(role),
                })
              }
            />
          </li>
        )}
      </AsyncList>
    </div>
  );
}
