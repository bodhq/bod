import { zPasswordChange } from "@bod/api-client/zod.gen";
import { History, KeyRound, Laptop, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";

import { AuthForm } from "../../auth/components/AuthForm";
import { AuthContent } from "../../auth/components/AuthFrame";
import { useAuth } from "../../auth/hooks/useAuth";
import { authPaths } from "../../auth/routes";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { FormGrid } from "../../ui/layout/FormGrid";
import { Section } from "../../ui/layout/Page";
import { SettingsWorkspace } from "../../ui/layout/Settings";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { LinkedMethods } from "../components/LinkedMethods";
import { LoginHistory } from "../components/LoginHistory";
import { SessionRow } from "../components/SessionRow";
import { useMfaStatus } from "../hooks/useMfaSettings";
import { useSecuritySettings } from "../hooks/useSecuritySettings";
import { useSettingsNavigation } from "../hooks/useSettingsNavigation";

function SignOut({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const { logoutAsync, isPending } = useAuth();
  return (
    <NavigationButton
      size="default"
      disabled={disabled || isPending}
      onClick={() => void logoutAsync().catch(() => undefined)}
    >
      {t("auth.signOut")}
    </NavigationButton>
  );
}

export default function SecurityView() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const { current_password: current, new_password: next } = zPasswordChange.shape;
  const passwordHint =
    next.minLength === null
      ? undefined
      : t("security.passwordDescription", { min: next.minLength });
  const firstPassword = !!user?.must_change_password;
  const { status, canRead, canManage, canEnroll, required } = useMfaStatus(firstPassword);
  const { active, items } = useSettingsNavigation([
    ...(!firstPassword && (canRead || required)
      ? [{ id: "methods", title: t("security.signIn"), icon: ShieldCheck }]
      : []),
    { id: "password", title: t("auth.password"), icon: KeyRound },
    ...(!firstPassword ? [{ id: "devices", title: t("security.devices"), icon: Laptop }] : []),
    ...(!firstPassword && canRead
      ? [{ id: "history", title: t("methods.history"), icon: History }]
      : []),
  ]);
  const errorId = useId();
  const model = useSecuritySettings(active === "devices");
  const {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    passwordError,
    passwordErrorFields,
    setPasswordError,
    changePassword,
    sessions,
    sessionContent,
    refetchSessions,
    revokeMutation,
    revokeMultipleMutation,
    currentSessionId,
    handleRevoke,
    handleRevokeAllOther,
    handleRevokeAll,
  } = model;
  const [checked, setChecked] = useState(false);
  const mismatch = firstPassword && checked && !!confirmPassword && newPassword !== confirmPassword;
  const fields = (
    <>
      <Input
        label={t(firstPassword ? "security.temporaryPassword" : "security.currentPassword")}
        name="current_password"
        className="ui-field-wide"
        type="password"
        autoComplete="current-password"
        minLength={current.minLength ?? undefined}
        maxLength={current.maxLength ?? undefined}
        aria-describedby={passwordError ? errorId : undefined}
        error={passwordErrorFields.includes("current")}
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        required
        disabled={changePassword.isPending}
      />
      <Input
        label={t("security.newPassword")}
        name="new_password"
        description={firstPassword ? passwordHint : undefined}
        type="password"
        autoComplete="new-password"
        aria-describedby={passwordError ? errorId : undefined}
        error={passwordErrorFields.includes("new")}
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
        minLength={next.minLength ?? undefined}
        maxLength={next.maxLength ?? undefined}
        required
        disabled={changePassword.isPending}
      />
      <Input
        label={t(firstPassword ? "security.repeatPassword" : "security.confirmPassword")}
        name="confirm_password"
        onBlur={firstPassword ? () => setChecked(true) : undefined}
        type="password"
        autoComplete="new-password"
        aria-describedby={passwordError ? errorId : undefined}
        error={
          mismatch ? t("security.passwordMismatch") : passwordErrorFields.includes("confirmation")
        }
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        minLength={next.minLength ?? undefined}
        maxLength={next.maxLength ?? undefined}
        required
        disabled={changePassword.isPending}
      />
    </>
  );
  if (firstPassword) {
    return (
      <AuthContent title={t("security.firstPasswordTitle")}>
        <AuthForm
          feedback={{
            id: errorId,
            hint: t("security.firstPasswordDescription", { username: user.username }),
            error: passwordError,
          }}
          submitLabel={t("security.saveFirstPassword")}
          pending={changePassword.isPending}
          onSubmit={(event) => {
            event.preventDefault();
            if (changePassword.isPending || !event.currentTarget.reportValidity()) return;
            setChecked(true);
            if (newPassword !== confirmPassword) {
              event.currentTarget
                .querySelector<HTMLInputElement>('input[name="confirm_password"]')
                ?.focus();
              return;
            }
            changePassword.mutate();
          }}
          alternatives={<SignOut disabled={changePassword.isPending} />}
        >
          <Input type="hidden" name="username" autoComplete="username" value={user.username} />
          {fields}
        </AuthForm>
      </AuthContent>
    );
  }
  return (
    <SettingsWorkspace label={t("security.title")} items={items}>
      {active === "methods" && (
        <Section
          icon={<ShieldCheck aria-hidden="true" />}
          title={t("identity.mfa")}
          description={t(
            required && !status.data?.enabled ? "identity.requiredHint" : "identity.description",
          )}
        >
          {status.isPending ? (
            <LoadingState layout="inline" />
          ) : status.isError ? (
            <ErrorState error={status.error} onRetry={status.refetch} />
          ) : (
            <div className="account-mfa-status">
              <p>{t(status.data.enabled ? "identity.enabled" : "identity.disabled")}</p>
              {(canEnroll || canManage) && (
                <NavigationLink href={authPaths.mfa}>
                  {t(status.data.enabled ? "identity.manage" : "identity.enable")}
                </NavigationLink>
              )}
            </div>
          )}
        </Section>
      )}
      {active === "methods" && canManage && status.data && (
        <LinkedMethods mfa={status.data.enabled} />
      )}
      {active === "password" && (
        <Section
          icon={<KeyRound aria-hidden="true" />}
          title={t("security.changePassword")}
          description={passwordHint}
        >
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              setPasswordError(null);
              changePassword.mutate();
            }}
          >
            <FormGrid>{fields}</FormGrid>
            <FormActions
              dirty={!!(currentPassword || newPassword || confirmPassword)}
              pending={changePassword.isPending}
              submitLabel={t("security.changePassword")}
              status={
                <SaveStatus
                  id={errorId}
                  dirty={!!(currentPassword || newPassword || confirmPassword)}
                  pending={changePassword.isPending}
                  saved={changePassword.isSuccess}
                  error={passwordError}
                />
              }
            />
          </form>
        </Section>
      )}

      {active === "devices" && (
        <Section
          title={t("security.devices")}
          description={t("security.devicesDescription")}
          icon={<Laptop aria-hidden="true" />}
          actions={
            sessions && sessions.length > 0 ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRevokeAllOther}
                  tone="danger"
                  disabled={
                    revokeMultipleMutation.isPending ||
                    revokeMutation.isPending ||
                    sessions.length <= 1 ||
                    !currentSessionId
                  }
                  title={!currentSessionId ? t("security.currentUnknown") : undefined}
                >
                  {t("security.signOutOthers")}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRevokeAll}
                  tone="danger"
                  disabled={revokeMultipleMutation.isPending || revokeMutation.isPending}
                >
                  {t("security.signOutAll")}
                </Button>
              </>
            ) : undefined
          }
        >
          <AsyncList
            state={sessionContent}
            onRetry={() => refetchSessions()}
            label={t("security.devices")}
            className="ui-plain-list"
            getKey={(session) => session.id}
            empty={
              <ErrorState
                title={t("security.sessionMissing")}
                message={t("security.sessionMissingDescription")}
                action={
                  <Button variant="secondary" size="sm" onClick={() => refetchSessions()}>
                    {t("security.reload")}
                  </Button>
                }
              />
            }
          >
            {(value) => (
              <SessionRow
                value={value}
                currentId={currentSessionId}
                onRevoke={handleRevoke}
                pending={revokeMutation.isPending || revokeMultipleMutation.isPending}
              />
            )}
          </AsyncList>
        </Section>
      )}
      {active === "history" && <LoginHistory deviceName={model.deviceName} />}
    </SettingsWorkspace>
  );
}
