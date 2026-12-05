"use client";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { Button } from "@/core/ui/actions/Button";
import { Checkbox } from "@/core/ui/forms/Checkbox";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { Input } from "@/core/ui/forms/Input";
import { Panel } from "@/core/ui/layout/Panel";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";
export function RolesPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const confirm = useConfirm();
  const {
    roleCode,
    setRoleCode,
    roleName,
    setRoleName,
    roleDescription,
    setRoleDescription,
    roleSchoolScope,
    setRoleSchoolScope,
    rolePermissions,
    setRolePermissions,
    editingRole,
    setEditingRole,
    rolesQuery,
    permissionsQuery,
    saveRole,
    deleteRole,
    beginEditRole,
  } = model;
  return (
    <div className="space-y-6">
      <Panel
        as="form"
        padded={false}
        className="ui-stack p-4"
        onSubmit={(event) => {
          event.preventDefault();
          saveRole.mutate();
        }}
      >
        <h2 className="font-semibold">
          {editingRole ? `Upravit roli ${editingRole}` : "Nová role"}
        </h2>
        {!editingRole && (
          <Input
            label="Kód role"
            value={roleCode}
            onChange={(event) => setRoleCode(event.target.value)}
            required
            pattern="[a-z][a-z0-9_-]*"
            maxLength={64}
          />
        )}
        <Input
          label="Název role"
          value={roleName}
          onChange={(event) => setRoleName(event.target.value)}
          required
          maxLength={100}
        />
        <Input
          label="Popis"
          value={roleDescription}
          onChange={(event) => setRoleDescription(event.target.value)}
          maxLength={255}
        />
        <div className="ui-field">
          <p className="text-sm font-medium">Školní identita</p>
          <ChoiceGroup
            label="Školní identita"
            value={roleSchoolScope}
            disabled={["admin", "teacher", "student", "parent"].includes(editingRole ?? "")}
            onChange={(value) => setRoleSchoolScope(value as typeof roleSchoolScope)}
            options={[
              { value: "", label: "Provozní role" },
              { value: "teacher", label: "Učitel" },
              { value: "student", label: "Žák" },
              { value: "parent", label: "Rodič" },
            ]}
          />
        </div>
        <p className="text-sm text-(--color-muted-foreground)">
          Určuje vlastní výuku nebo propojené děti. Oprávnění vyberte samostatně.
        </p>
        {rolePermissions.includes("attendance.excuse") && (
          <div className="ui-stack">
            <p className="text-sm">
              Omlouvání vlastní třídy vyžaduje školní identitu „Učitel“ a přiřazení účtu jako
              třídního učitele v evidenci Škola → Třídy. Rozsah se ověřuje podle zařazení žáka v den
              absence.
            </p>
            {roleSchoolScope !== "teacher" && (
              <p role="status" className="text-sm">
                Pro třídního učitele zvolte školní identitu „Učitel“. Samotné oprávnění k
                rozhodování neurčuje, které třídě účet patří.
              </p>
            )}
            <p className="text-sm">
              Pro běžnou práci třídního přidejte také čtení třídnice. Oprávnění „Spravovat všechny
              zápisy třídnice a docházku“ rozšiřuje přístup na celou školu.
            </p>
          </div>
        )}
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Oprávnění</legend>
          {(permissionsQuery.data ?? []).map((permission) => (
            <label
              key={permission.code}
              className="flex min-w-0 items-start gap-2 rounded-lg bg-(--color-surface-200) p-3 text-sm"
            >
              <Checkbox
                className="mt-1"
                checked={rolePermissions.includes(permission.code)}
                onChange={(event) =>
                  setRolePermissions((current) =>
                    event.target.checked
                      ? [...current, permission.code]
                      : current.filter((code) => code !== permission.code),
                  )
                }
              />
              <span className="min-w-0">
                <span className="block font-medium">{permission.description}</span>
                <code className="text-xs text-(--color-muted-foreground)">{permission.code}</code>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" isLoading={saveRole.isPending}>
            Uložit roli
          </Button>
          {editingRole && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingRole(null);
                setRoleCode("");
                setRoleName("");
                setRoleDescription("");
                setRolePermissions([]);
                setRoleSchoolScope("");
              }}
            >
              Zrušit úpravy
            </Button>
          )}
        </div>
      </Panel>
      <div className="access-role-list">
        {(rolesQuery.data ?? []).map((role) => (
          <Panel
            as="article"
            key={role.code}
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-semibold">
                {role.name}{" "}
                <code className="ml-1 text-xs font-normal text-(--color-muted-foreground)">
                  {role.code}
                </code>
              </p>
              <p className="mt-1 text-sm text-(--color-muted-foreground)">
                {role.description || `${role.permission_codes?.length ?? 0} oprávnění`}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => beginEditRole(role)}>
                Upravit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  confirm({
                    title: "Odstranit roli?",
                    description: `Opravdu chcete odstranit roli ${role.name}?`,
                    confirmLabel: "Odstranit",
                    destructive: true,
                    onConfirm: () => deleteRole.mutateAsync(role),
                  })
                }
              >
                Odstranit
              </Button>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
