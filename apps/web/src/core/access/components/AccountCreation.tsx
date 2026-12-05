"use client";

import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { Button } from "@/core/ui/actions/Button";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { Input } from "@/core/ui/forms/Input";
import { Select } from "@/core/ui/forms/Select";
import { Textarea } from "@/core/ui/forms/Textarea";

export function AccountCreation({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const [mode, setMode] = useState<"single" | "batch">("single");
  const {
    username,
    setUsername,
    batchUsernames,
    setBatchUsernames,
    selectedRole,
    setSelectedRole,
    rolesQuery,
    createAccount,
    createAccounts,
  } = model;
  return (
    <details className="account-create">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Vytvořit nové účty</summary>
      <div className="ui-stack mt-4">
        <ChoiceGroup
          label="Způsob vytvoření účtů"
          value={mode}
          onChange={setMode}
          options={[
            { value: "single", label: "Jeden účet" },
            { value: "batch", label: "Více účtů" },
          ]}
        />
        <Select
          label="Role nových účtů"
          value={selectedRole}
          onChange={(event) => setSelectedRole(event.target.value)}
        >
          <option value="">Bez role</option>
          {(rolesQuery.data ?? []).map((role) => (
            <option key={role.code} value={role.code}>
              {role.name}
            </option>
          ))}
        </Select>
        {mode === "single" ? (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              createAccount.mutate();
            }}
          >
            <Input
              className="flex-1"
              label="Nové uživatelské jméno"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={64}
            />

            <Button type="submit" isLoading={createAccount.isPending}>
              Vytvořit účet
            </Button>
          </form>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              createAccounts.mutate();
            }}
          >
            <div>
              <h3 className="text-sm font-semibold">Hromadné vytvoření</h3>
              <p className="mt-1 text-xs text-(--color-muted-foreground)">
                Zadejte jména oddělená novým řádkem, čárkou nebo středníkem (nejvýše 100).
              </p>
            </div>
            <Textarea
              label="Přihlašovací jména nových účtů"
              value={batchUsernames}
              onChange={(event) => setBatchUsernames(event.target.value)}
              placeholder={"novak.jan\nsvobodova.anna"}
              required
            />
            <div className="flex justify-end">
              <Button type="submit" isLoading={createAccounts.isPending}>
                Vytvořit účty
              </Button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
