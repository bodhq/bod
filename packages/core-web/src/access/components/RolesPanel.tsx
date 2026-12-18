import type { ComponentType } from "react";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useId, useState } from "react";

import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { Button } from "../../ui/actions/Button";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { searchText } from "../../ui/search";
import { PermissionPicker } from "./PermissionPicker";
import { RoleRow } from "./RoleRow";

export function RolesPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const formId = useId();
  const [search, setSearch] = useState("");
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
    saveRole.reset();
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
    <Panel className="ui-stack gap-3">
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
      <Input
        type="search"
        aria-label={t("access.searchRole")}
        placeholder={t("access.searchRole")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {(creating || editingRole) && (
        <Dialog
          open
          title={
            editingRole
              ? t("access.editRole", {
                  code:
                    rolesQuery.data?.find((role) => role.code === editingRole)?.name ?? editingRole,
                })
              : t("access.newRole")
          }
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
            <Input
              disabled={saveRole.isPending}
              label={t("access.roleName")}
              value={roleName}
              onChange={(event) => setRoleName(event.target.value)}
              required
              maxLength={100}
            />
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
            {rolesQuery.isError && (
              <ErrorState error={rolesQuery.error} onRetry={() => rolesQuery.refetch()} />
            )}
            <PermissionPicker
              permissions={permissionsQuery.data ?? []}
              selected={rolePermissions}
              onChange={setRolePermissions}
              disabled={saveRole.isPending || unavailable}
              state={queryContent(permissionsQuery)}
              onRetry={() => permissionsQuery.refetch()}
            />
            {Help && <Help context={roleContext} permissions={rolePermissions} />}
            {saveRole.isError && <ErrorState error={saveRole.error} />}
            <FormActions
              form={formId}
              onCancel={close}
              dirty={dirty}
              pending={saveRole.isPending}
              disabled={unavailable || !dirty}
              submitLabel={t("access.saveRole")}
            />
          </form>
        </Dialog>
      )}
      <AsyncList
        state={queryContent(rolesQuery, () =>
          (rolesQuery.data ?? []).filter((role) =>
            searchText(`${role.name} ${role.code} ${role.description ?? ""}`).includes(
              searchText(search),
            ),
          ),
        )}
        onRetry={() => rolesQuery.refetch()}
        label={t("access.roles")}
        className="ui-plain-list"
        empty={
          <EmptyState title={t(search.trim() ? "access.noMatchingRoles" : "access.noRoles")} />
        }
        getKey={(role) => role.code}
      >
        {(value) => (
          <RoleRow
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
        )}
      </AsyncList>
    </Panel>
  );
}
