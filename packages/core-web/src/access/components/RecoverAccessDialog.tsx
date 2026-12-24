import type { UserRead } from "@bod/api-client";

import { useId } from "react";

import { VerificationFields } from "../../auth/components/VerificationFields";
import { authPaths } from "../../auth/routes";
import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { NavigationLink } from "../../ui/navigation/NavigationButton";
import { Dialog } from "../../ui/overlays/Dialog";
import { useRecoverAccess } from "../hooks/useLoginSecurity";
import { IssuedCredentials } from "./IssuedCredentials";

export function RecoverAccessDialog({
  account,
  onClose,
}: {
  account: UserRead;
  onClose: () => void;
}) {
  const form = useId();
  const { t } = useTranslation();
  const { verification, username, setUsername, recover, valid, submit } = useRecoverAccess(account);
  const { status } = verification;
  return (
    <Dialog
      dismissOnBackdrop={false}
      open
      title={t("methods.recoverTitle", { username: account.username })}
      description={t(recover.isSuccess ? "methods.recovered" : "methods.recoverHint")}
      busy={recover.isPending}
      onClose={onClose}
    >
      {recover.isSuccess ? (
        <IssuedCredentials
          accounts={[
            { username: recover.data.user.username, password: recover.data.temporary_password },
          ]}
          onDismiss={onClose}
        />
      ) : !verification.canManage ? (
        <p>{t("methods.noManage")}</p>
      ) : status.isPending ? (
        <LoadingState layout="inline" />
      ) : status.isError ? (
        <ErrorState error={status.error} onRetry={status.refetch} />
      ) : !verification.mfa ? (
        <NavigationLink href={authPaths.security}>{t("methods.requireMfa")}</NavigationLink>
      ) : (
        <form
          className="ui-stack"
          id={form}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Input
            required
            label={t("methods.confirmUsername", { username: account.username })}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            disabled={recover.isPending}
            onChange={(event) => setUsername(event.target.value)}
          />
          <VerificationFields model={verification} mfa disabled={recover.isPending} />
          <FormActions
            form={form}
            onCancel={onClose}
            disabled={!valid}
            pending={recover.isPending}
            submitTone="danger"
            submitLabel={t("methods.recover")}
            status={<SaveStatus pending={recover.isPending} error={recover.error} />}
          />
        </form>
      )}
    </Dialog>
  );
}
