import type { useAccessManagement } from "../hooks/useAccessManagement";

import { zRoleCreate, zRoleWrite } from "@bod/api-client/zod.gen";
import { useEffect, useId, useRef, useState } from "react";

import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { Button } from "../../ui/actions/Button";
import { CreateButton } from "../../ui/actions/CreateButton";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { DetailList, DetailSection } from "../../ui/layout/Detail";
import { Stack } from "../../ui/layout/Flow";
import { Panel, PanelHeader, PanelToolbar } from "../../ui/layout/Panel";
import { ValueText } from "../../ui/layout/ValueText";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { searchText } from "../../ui/search";
import { usePermissionLabel } from "../hooks/usePermissionLabel";
import { PermissionPicker } from "./PermissionPicker";
import { RoleRow } from "./RoleRow";

export function RolesPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const formId = useId();
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const contexts = useExtension("access.role-contexts") ?? [];
  const defaults = useExtension("access.default-roles") ?? [];
  const Help = useExtension("access.role-help");
  const {
    roleCode,
    setRoleCode,
    roleName,
    setRoleName,
    roleDescription,
    setRoleDescription,
    roleContext,
    setRoleContext,
    roleConflict,
    reapplyPermissions,
    permissionChanges,
    incomingPermissions,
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
  const label = usePermissionLabel(permissionsQuery.data);
  const fields = editingRole ? zRoleWrite.shape : zRoleCreate.shape;
  const canSave =
    dirty &&
    !unavailable &&
    (editingRole || zRoleCreate.shape.code.safeParse(roleCode).success) &&
    fields.name.safeParse(roleName.trim()).success &&
    fields.description.safeParse(roleDescription.trim()).success &&
    fields.permission_codes.safeParse(rolePermissions).success;
  const conflictNotice = useRef<HTMLParagraphElement>(null);
  const conflictAfterSave = roleConflict && saveRole.isError;
  useEffect(() => {
    if (conflictAfterSave) conflictNotice.current?.focus();
  }, [conflictAfterSave]);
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
    <Panel stack="compact">
      <PanelHeader title={t("access.roles")} description={t("access.rolesDescription")} />
      <PanelToolbar
        align="end"
        actions={
          <CreateButton
            onClick={() => {
              reset();
              setCreating(true);
            }}
          >
            {t("access.newRole")}
          </CreateButton>
        }
      >
        <Input
          type="search"
          aria-label={t("access.searchRole")}
          placeholder={t("access.searchRole")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </PanelToolbar>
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
              if (canSave && !saveRole.isPending)
                saveRole.mutate(undefined, { onSuccess: () => setCreating(false) });
            }}
          >
            <Input
              disabled={saveRole.isPending}
              label={t("access.roleName")}
              value={roleName}
              onChange={(event) => setRoleName(event.target.value)}
              required
              maxLength={fields.name.maxLength ?? undefined}
            />
            {!editingRole && (
              <Input
                disabled={saveRole.isPending}
                label={t("access.roleCode")}
                description={t("access.codeDescription")}
                value={roleCode}
                onChange={(event) => setRoleCode(event.target.value)}
                required
                minLength={zRoleCreate.shape.code.minLength ?? undefined}
                maxLength={zRoleCreate.shape.code.maxLength ?? undefined}
              />
            )}
            <Input
              disabled={saveRole.isPending}
              label={t("access.description")}
              value={roleDescription}
              onChange={(event) => setRoleDescription(event.target.value)}
              maxLength={fields.description.unwrap().unwrap().maxLength ?? undefined}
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
            <PermissionSummary changes={permissionChanges} label={label} />
            {roleConflict ? (
              <Stack>
                <p role="alert" ref={conflictNotice} tabIndex={-1}>
                  {t(reapplyPermissions ? "access.permissionsConflict" : "access.roleConflict")}
                </p>
                {incomingPermissions && (
                  <PermissionSummary changes={incomingPermissions} label={label} incoming />
                )}
                {reapplyPermissions && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saveRole.isPending}
                    onClick={reapplyPermissions}
                  >
                    {t("access.reapplyChanges")}
                  </Button>
                )}
              </Stack>
            ) : (
              saveRole.isError && <ErrorState error={saveRole.error} />
            )}
            <FormActions
              form={formId}
              onCancel={close}
              dirty={dirty}
              pending={saveRole.isPending}
              disabled={!canSave}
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

function PermissionSummary({
  changes,
  label,
  incoming = false,
}: {
  changes: ReturnType<typeof useAccessManagement>["permissionChanges"];
  label: ReturnType<typeof usePermissionLabel>;
  incoming?: boolean;
}) {
  const { t } = useTranslation();
  if (!changes.added.length && !changes.removed.length) return null;
  return (
    <DetailSection title={t(incoming ? "access.incomingChanges" : "access.roleChanges")}>
      <DetailList
        items={[
          ...changes.added.map((code) => ({
            key: code,
            label: (
              <ValueText tone="success">
                {t(incoming ? "access.granted" : "access.grant")}
              </ValueText>
            ),
            value: label(code),
          })),
          ...changes.removed.map((code) => ({
            key: code,
            label: (
              <ValueText tone="warning">
                {t(incoming ? "access.revoked" : "access.revoke")}
              </ValueText>
            ),
            value: label(code),
          })),
        ]}
      />
    </DetailSection>
  );
}
