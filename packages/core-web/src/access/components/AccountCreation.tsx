import type { useAccessManagement } from "../hooks/useAccessManagement";

import { UserPlus } from "lucide-react";
import { useId, useState } from "react";

import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { CreateButton } from "../../ui/actions/CreateButton";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { Textarea } from "../../ui/forms/Textarea";
import { DataTable } from "../../ui/layout/DataTable";
import { SupportingText } from "../../ui/layout/Flow";
import { FormGrid } from "../../ui/layout/FormGrid";
import { ValueText } from "../../ui/layout/ValueText";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { accountFields, batchLimits, parseAccountBatch } from "../account-batch";

export function AccountCreation({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <CreateButton
        icon={UserPlus}
        disabled={!!model.issuedAccounts.length}
        onClick={() => setOpen(true)}
      >
        {t("access.createAccountsTitle")}
      </CreateButton>
      {open && <AccountCreationForm model={model} onClose={() => setOpen(false)} />}
    </>
  );
}

function AccountCreationForm({
  model,
  onClose,
}: {
  model: ReturnType<typeof useAccessManagement>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const formId = useId();
  const [mode, setMode] = useState<"single" | "batch">("batch");
  const [profile, setProfile] = useState({ first_name: "", last_name: "", email: "" });
  const {
    username,
    setUsername,
    batchUsernames,
    setBatchUsernames,
    selectedRole,
    roleUnavailable,
    setSelectedRole,
    accountRolesQuery: rolesQuery,
    createAccount,
    createAccounts,
  } = model;
  const batch = parseAccountBatch(batchUsernames, selectedRole);
  const creation = mode === "single" ? createAccount : createAccounts;
  const pending = createAccount.isPending || createAccounts.isPending;
  const disabled =
    roleUnavailable ||
    (mode === "batch" &&
      (batch.users.length < batchLimits.min ||
        !!batch.issues.length ||
        batch.users.length > batchLimits.max));
  const dirty = !!username || !!batchUsernames || Object.values(profile).some(Boolean);
  useUnsavedChanges(dirty && !pending);
  function close() {
    if (pending) return;
    if (!dirty) {
      onClose();
      return;
    }
    confirm({
      title: t("records.discardTitle"),
      description: t("records.discardDescription"),
      confirmLabel: t("records.discardAction"),
      destructive: true,
      onConfirm: () => {
        setUsername("");
        setBatchUsernames("");
        onClose();
      },
    });
  }
  return (
    <Dialog open title={t("access.createAccountsTitle")} onClose={close} busy={pending} size="wide">
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled || pending) return;
          if (mode === "single") createAccount.mutate(profile, { onSuccess: onClose });
          else createAccounts.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <fieldset disabled={pending} className="ui-stack">
          <p className="text-sm">{t("access.creationHint")}</p>
          <Select
            label={t("access.newAccountsRole")}
            value={selectedRole}
            onValueChange={setSelectedRole}
            disabled={rolesQuery.isPending}
          >
            <option value="">{t("access.withoutRole")}</option>
            {(rolesQuery.data ?? []).map((role) => (
              <option key={role.code} value={role.code}>
                {role.name}
              </option>
            ))}
          </Select>
          {rolesQuery.isError && (
            <ErrorState error={rolesQuery.error} onRetry={() => rolesQuery.refetch()} />
          )}
          {roleUnavailable && rolesQuery.isSuccess && (
            <ErrorState message={t("access.roleUnavailable")} />
          )}
          <ChoiceGroup
            label={t("access.creationMode")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "batch", label: t("access.multipleAccounts") },
              { value: "single", label: t("access.singleAccount") },
            ]}
          />
          {mode === "single" ? (
            <FormGrid>
              <Input
                label={t("access.username")}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
                minLength={accountFields.username.minLength ?? undefined}
                maxLength={accountFields.username.maxLength ?? undefined}
              />
              <Input
                label={t("profile.firstName")}
                value={profile.first_name}
                onChange={(event) => setProfile({ ...profile, first_name: event.target.value })}
                maxLength={accountFields.firstName.maxLength ?? undefined}
              />
              <Input
                label={t("profile.lastName")}
                value={profile.last_name}
                onChange={(event) => setProfile({ ...profile, last_name: event.target.value })}
                maxLength={accountFields.lastName.maxLength ?? undefined}
              />
              <Input
                label={t("profile.email")}
                type="email"
                maxLength={accountFields.email.maxLength ?? undefined}
                value={profile.email}
                onChange={(event) => setProfile({ ...profile, email: event.target.value })}
              />
            </FormGrid>
          ) : (
            <>
              <Textarea
                label={t("access.batchUsernames")}
                description={t("access.batchDescription", batchLimits)}
                value={batchUsernames}
                onChange={(event) => setBatchUsernames(event.target.value)}
                placeholder={t("copy.accountExample")}
                required
                rows={6}
              />
              {batch.issues.map((issue) => (
                <p role="alert" key={issue.line} className="text-sm text-(--color-destructive)">
                  {t(issue.kind === "duplicate" ? "access.batchDuplicate" : "access.batchInvalid", {
                    line: issue.line,
                  })}
                </p>
              ))}
              {batch.users.length > batchLimits.max && (
                <ErrorState message={t("access.batchCountError", batchLimits)} />
              )}
              {batch.users.length > 0 && (
                <>
                  <ValueText>
                    {t("access.batchPreviewCount", { count: batch.users.length })}
                  </ValueText>
                  <DataTable
                    label={t("access.batchPreview")}
                    rows={batch.users.slice(0, 5)}
                    getKey={(user) => user.username}
                    columns={[
                      {
                        key: "username",
                        label: t("access.username"),
                        render: (user) => user.username,
                      },
                      {
                        key: "name",
                        label: t("access.batchName"),
                        render: (user) =>
                          [user.first_name, user.last_name].filter(Boolean).join(" ") ||
                          t("access.batchNoName"),
                      },
                      {
                        key: "email",
                        label: t("profile.email"),
                        render: (user) => user.email ?? "—",
                      },
                    ]}
                  />
                  <SupportingText>{t("access.batchPreviewHint")}</SupportingText>
                </>
              )}
            </>
          )}
        </fieldset>
        {creation.isError && <ErrorState error={creation.error} />}
        <FormActions
          form={formId}
          onCancel={close}
          dirty={dirty}
          pending={pending}
          disabled={disabled}
          submitLabel={t(mode === "batch" ? "access.createAccounts" : "access.createAccount")}
        />
      </form>
    </Dialog>
  );
}
