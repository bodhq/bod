import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { queryContent } from "../../api/query-content";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { BadgeGroup } from "../../ui/feedback/Badge";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Checkbox } from "../../ui/forms/Checkbox";
import { FormActions } from "../../ui/forms/FormActions";
import { ValueText } from "../../ui/layout/ValueText";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";

export function AccountRolesDialog({
  account,
  model,
  onClose,
}: {
  account: UserRead;
  model: ReturnType<typeof useAccessManagement>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const confirm = useConfirm();
  const [selected, setSelected] = useState(account.roles ?? []);
  const dirty = [...selected].sort().join("\n") !== [...(account.roles ?? [])].sort().join("\n");
  const save = useMutation({
    mutationFn: () => model.updateAccount.mutateAsync({ account, patch: { role_codes: selected } }),
    onSuccess: onClose,
  });
  useUnsavedChanges(dirty && !save.isSuccess);
  const close = () => {
    if (save.isPending) return;
    if (!dirty) return onClose();
    confirm({
      title: t("records.discardTitle"),
      description: t("records.discardDescription"),
      confirmLabel: t("records.discardAction"),
      destructive: true,
      onConfirm: onClose,
    });
  };
  const roles = model.rolesQuery.data ?? [];
  const codes = [...new Set([...roles.map((role) => role.code), ...(account.roles ?? [])])];
  return (
    <Dialog
      open
      title={t("access.accountRoles", { username: account.username })}
      description={t("access.accountRolesHint")}
      onClose={close}
      busy={save.isPending}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && model.rolesQuery.isSuccess && !save.isPending) save.mutate();
        }}
      >
        <BadgeGroup>
          <ValueText>{account.display_name || account.username}</ValueText>
          <ValueText>{t("access.selectedRoles", { count: selected.length })}</ValueText>
        </BadgeGroup>
        <AsyncList
          state={queryContent(model.rolesQuery, () => codes)}
          label={t("access.roles")}
          className="ui-plain-list ui-stack"
          onRetry={() => model.rolesQuery.refetch()}
          empty={<EmptyState title={t("access.noRoles")} />}
          getKey={(code) => code}
        >
          {(item) => {
            const code = item.status === "ready" ? item.data : null;
            return (
              <li>
                <Checkbox
                  label={
                    code ? (roles.find((role) => role.code === code)?.name ?? code) : <Skeleton />
                  }
                  checked={!!code && selected.includes(code)}
                  disabled={!code || save.isPending || !model.rolesQuery.isSuccess}
                  onChange={(event) => {
                    if (!code) return;
                    setSelected((previous) =>
                      event.target.checked
                        ? [...previous, code]
                        : previous.filter((item) => item !== code),
                    );
                  }}
                />
              </li>
            );
          }}
        </AsyncList>
        {save.isError && <ErrorState error={save.error} />}
        <FormActions
          form={formId}
          onCancel={close}
          dirty={dirty}
          pending={save.isPending}
          disabled={!dirty || !model.rolesQuery.isSuccess}
          submitLabel={t("access.saveAccountRoles")}
        />
      </form>
    </Dialog>
  );
}
