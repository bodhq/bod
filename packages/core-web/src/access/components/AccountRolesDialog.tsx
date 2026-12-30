import type { UserRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useDomainCommand } from "../../api/hooks/useDomainCommand";
import { queryContent } from "../../api/query-content";
import { refreshAuthUser } from "../../auth/session";
import { useAuthUser } from "../../auth/store";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { useActionFeedback } from "../../ui/feedback/useActionFeedback";
import { Checkbox } from "../../ui/forms/Checkbox";
import { FormActions } from "../../ui/forms/FormActions";
import { ValueGroup, ValueText } from "../../ui/layout/ValueText";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { accountRoleQuery } from "../api";

type Props = {
  account: UserRead;
  model: ReturnType<typeof useAccessManagement>;
  onClose: () => void;
};

export function AccountRolesDialog(props: Props) {
  const { t } = useTranslation();
  const query = useQuery({
    ...accountRoleQuery(props.account.id),
    enabled: props.model.canAssignRoles,
  });
  if (!props.model.canAssignRoles) return <RoleEditor {...props} />;
  if (!query.data || query.error)
    return (
      <Dialog
        open
        title={t("access.accountRoles", { username: props.account.username })}
        showCancel
        onClose={props.onClose}
      >
        {query.error ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : (
          <LoadingState />
        )}
      </Dialog>
    );
  return (
    <RoleEditor
      {...props}
      account={{ ...props.account, roles: query.data.role_codes }}
      revision={query.data.revision}
    />
  );
}

function RoleEditor({ account, model, onClose, revision }: Props & { revision?: string }) {
  const client = useQueryClient();
  const user = useAuthUser();
  const command = useDomainCommand("access");
  const [base] = useState({ roles: account.roles ?? [], revision });
  const { t } = useTranslation();
  const formId = useId();
  const confirm = useConfirm();
  const [selected, setSelected] = useState(account.roles ?? []);
  const dirty = [...selected].sort().join("\n") !== [...base.roles].sort().join("\n");
  const notify = useActionFeedback();
  const save = useMutation({
    mutationFn: async () => {
      if (!base.revision) {
        await model.updateAccount.mutateAsync({ account, patch: { role_codes: selected } });
        return;
      }
      await command.mutateAsync({
        method: "PUT",
        path: `/api/v1/accounts/${account.id}/roles`,
        body: { role_codes: selected, expected_revision: base.revision },
      });
      if (user?.id === account.id) await refreshAuthUser(client);
    },
    onSuccess: () => {
      notify("saved");
      onClose();
    },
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
  const rolesQuery = model.accountRolesQuery;
  const roles = rolesQuery.data ?? [];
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
          if (dirty && rolesQuery.isSuccess && !save.isPending) save.mutate();
        }}
      >
        <ValueGroup>
          <ValueText>{account.display_name || account.username}</ValueText>
          <ValueText>{t("access.selectedRoles", { count: selected.length })}</ValueText>
        </ValueGroup>
        <AsyncList
          state={queryContent(rolesQuery, () => codes)}
          label={t("access.roles")}
          className="ui-plain-list ui-stack"
          onRetry={() => rolesQuery.refetch()}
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
                  disabled={!code || save.isPending || !rolesQuery.isSuccess}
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
          disabled={!dirty || !rolesQuery.isSuccess}
          submitLabel={t("access.saveAccountRoles")}
        />
      </form>
    </Dialog>
  );
}
