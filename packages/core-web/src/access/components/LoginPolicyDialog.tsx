import type { RoleRead } from "@bod/api-client";

import { useId } from "react";

import { VerificationFields } from "../../auth/components/VerificationFields";
import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { FormActions } from "../../ui/forms/FormActions";
import { SwitchField } from "../../ui/forms/Switch";
import { Dialog } from "../../ui/overlays/Dialog";
import { useLoginPolicy } from "../hooks/useLoginSecurity";

export function LoginPolicyDialog({ role, onClose }: { role: RoleRead; onClose: () => void }) {
  const form = useId();
  const { t } = useTranslation();
  const { current, verification, policy, change, save, valid, submit } = useLoginPolicy(
    role.code,
    onClose,
  );
  const { status } = verification;
  return (
    <Dialog
      dismissOnBackdrop={false}
      open
      title={t("methods.policyTitle", { name: role.name })}
      description={t("methods.policyHint")}
      onClose={onClose}
      busy={save.isPending}
    >
      {!verification.canManage ? (
        <p>{t("methods.noManage")}</p>
      ) : current.isError ? (
        <ErrorState error={current.error} onRetry={current.refetch} />
      ) : status.isError ? (
        <ErrorState error={status.error} onRetry={status.refetch} />
      ) : !policy || status.isPending ? (
        <LoadingState layout="inline" />
      ) : (
        <form
          id={form}
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {(["passkey", "passkey_alone", "device", "email", "school"] as const).map((key) => (
            <SwitchField
              key={key}
              label={t(
                key === "passkey"
                  ? "methods.keys"
                  : key === "passkey_alone"
                    ? "methods.alone"
                    : `methods.${key}`,
              )}
              description={key === "passkey_alone" ? t("methods.aloneHint") : undefined}
              checked={policy[key]}
              disabled={save.isPending || (key === "passkey_alone" && !policy.passkey)}
              onChange={(value) => change(key, value)}
            />
          ))}
          <VerificationFields
            model={verification}
            mfa={verification.mfa}
            disabled={save.isPending}
          />
          <FormActions
            form={form}
            onCancel={onClose}
            pending={save.isPending}
            disabled={!valid}
            submitLabel={t("methods.savePolicy")}
            status={<SaveStatus pending={save.isPending} error={save.error} />}
          />
        </form>
      )}
    </Dialog>
  );
}
