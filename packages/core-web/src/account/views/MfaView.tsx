import { AuthFrame } from "../../auth/components/AuthFrame";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Section } from "../../ui/layout/Page";
import { StepProgress } from "../../ui/navigation/StepProgress";
import { AuthenticatorSetup } from "../components/AuthenticatorSetup";
import { RecoveryCodes } from "../components/RecoveryCodes";
import { useMfaSettings } from "../hooks/useMfaSettings";
import { AccountPage } from "../layout/AccountPage";

export function MfaView({ onEnrollment }: { onEnrollment: (codes: string[]) => void }) {
  const { t } = useTranslation();
  const model = useMfaSettings(onEnrollment);
  const { status, enabled, action, enrollment, recovery, save } = model;
  const disabling = enabled && action === "disable";
  const label = enabled
    ? disabling
      ? "identity.disable"
      : "identity.rotate"
    : enrollment
      ? "identity.confirm"
      : "identity.showQr";
  const incorrect =
    save.isError && "code" in save.error && save.error.code === "AUTH_INVALID_CREDENTIALS";
  const description = recovery
    ? "identity.keepCodes"
    : enabled
      ? "identity.enabled"
      : enrollment
        ? "identity.pairingHint"
        : "identity.startHint";
  return (
    <AccountPage title={t("identity.mfa")}>
      <Section
        title={t(recovery ? "identity.codes" : "identity.mfa")}
        description={model.canManage && (status.data || recovery) ? t(description) : undefined}
      >
        {!model.canManage ? (
          <ErrorState message={t("errors.AUTH_FORBIDDEN")} />
        ) : recovery ? (
          <RecoveryCodes codes={recovery} relogin={false} onFinish={model.finish} />
        ) : status.isPending ? (
          <LoadingState layout="detail" />
        ) : status.isError ? (
          <ErrorState error={status.error} onRetry={status.refetch} />
        ) : (
          <>
            {enabled ? (
              <>
                <p>{t("identity.remaining", { count: status.data.remaining_recovery_codes })}</p>
                <ChoiceGroup
                  stretch={false}
                  label={t("identity.mfa")}
                  value={action}
                  onChange={model.changeAction}
                  disabled={save.isPending}
                  options={[
                    { value: "rotate", label: t("identity.rotate") },
                    { value: "disable", label: t("identity.disable"), tone: "danger" },
                  ]}
                />
              </>
            ) : (
              <EnrollmentSteps current={enrollment ? 1 : 0} />
            )}
            <form
              className="account-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (model.valid) save.mutate();
              }}
            >
              <fieldset className="account-form" disabled={save.isPending}>
                {enrollment ? (
                  <AuthenticatorSetup
                    enrollment={enrollment}
                    factor={model.factor}
                    onChange={(value) => {
                      if (save.isError) save.reset();
                      model.setFactor(value);
                    }}
                    error={incorrect ? t("identity.invalidOtp") : undefined}
                  />
                ) : (
                  <div className={enabled ? "account-form-grid" : undefined}>
                    <Input
                      required
                      label={t("security.currentPassword")}
                      type="password"
                      autoComplete="current-password"
                      fieldWidth={enabled ? "full" : "standard"}
                      value={model.password}
                      onChange={(event) => model.setPassword(event.target.value)}
                    />
                    {enabled && (
                      <Input
                        label={t("identity.factor")}
                        required
                        value={model.factor}
                        autoComplete="one-time-code"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={100}
                        onChange={(event) => model.setFactor(event.target.value.trim())}
                      />
                    )}
                  </div>
                )}
                {(enrollment || enabled) && (
                  <p className="field-description">
                    {t(!enabled || disabling ? "identity.reloginHint" : "identity.rotateHint")}
                  </p>
                )}
                {model.expired && (
                  <p className="field-error" role="alert">
                    {t("identity.expired")}
                  </p>
                )}
                {save.isError && !model.expired && !(incorrect && enrollment) && (
                  <ErrorState error={save.error} />
                )}
              </fieldset>
              <FormActions
                onBack={model.back}
                submitLabel={t(label)}
                submitTone={disabling ? "danger" : undefined}
                disabled={!model.valid}
                pending={save.isPending}
              />
            </form>
          </>
        )}
      </Section>
    </AccountPage>
  );
}

export function MfaRecoveryView({ codes }: { codes: string[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  useUnsavedChanges(true);
  return (
    <AuthFrame wide title={t("identity.mfa")} description={t("identity.codesHint")}>
      <EnrollmentSteps current={2} />
      <RecoveryCodes codes={codes} relogin onFinish={() => router.replace("/login")} />
    </AuthFrame>
  );
}

function EnrollmentSteps({ current }: { current: number }) {
  const { t } = useTranslation();
  return (
    <StepProgress
      steps={[t("identity.stepPassword"), t("identity.stepPair"), t("identity.codes")]}
      current={current}
      compactOnNarrow
    />
  );
}
