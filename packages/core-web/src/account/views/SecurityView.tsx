import { Laptop } from "lucide-react";
import { useId } from "react";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { Button, ButtonLink } from "../../ui/actions/Button";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Section } from "../../ui/layout/Page";
import "../account.css";
import { SessionRow } from "../components/SessionRow";
import { useMfaStatus } from "../hooks/useMfaSettings";
import { useSecuritySettings } from "../hooks/useSecuritySettings";
import { AccountPage } from "../layout/AccountPage";

export default function SecurityView() {
  const { t } = useTranslation();
  const firstPassword = !!useAuthUser()?.must_change_password;
  const { status, canRead, canManage } = useMfaStatus();
  const errorId = useId();
  const model = useSecuritySettings();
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
  return (
    <AccountPage title={t("security.title")}>
      <section className="account-settings">
        {canRead && (
          <Section title={t("identity.mfa")} description={t("identity.description")}>
            {status.isPending ? (
              <LoadingState layout="inline" />
            ) : status.isError ? (
              <ErrorState error={status.error} onRetry={status.refetch} />
            ) : (
              <div className="account-mfa-status">
                <p>{t(status.data.enabled ? "identity.enabled" : "identity.disabled")}</p>
                {canManage && (
                  <ButtonLink variant="secondary" href="/app/settings/security/mfa">
                    {t(status.data.enabled ? "identity.manage" : "identity.enable")}
                  </ButtonLink>
                )}
              </div>
            )}
          </Section>
        )}
        <Section
          title={t(firstPassword ? "security.firstPasswordTitle" : "security.changePassword")}
          description={t(
            firstPassword ? "security.firstPasswordDescription" : "security.passwordDescription",
          )}
        >
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              setPasswordError(null);
              changePassword.mutate();
            }}
          >
            <div className="account-form-grid">
              <Input
                label={t("security.currentPassword")}
                className="sm:col-span-2"
                fieldWidth="standard"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                aria-describedby={passwordError ? errorId : undefined}
                error={passwordErrorFields.includes("current")}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                disabled={changePassword.isPending}
              />
              <Input
                label={t("security.newPassword")}
                type="password"
                autoComplete="new-password"
                aria-describedby={passwordError ? errorId : undefined}
                error={passwordErrorFields.includes("new")}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={changePassword.isPending}
              />
              <Input
                label={t("security.confirmPassword")}
                type="password"
                autoComplete="new-password"
                aria-describedby={passwordError ? errorId : undefined}
                error={passwordErrorFields.includes("confirmation")}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={changePassword.isPending}
              />
            </div>
            {passwordError && (
              <p id={errorId} className="field-error" role="alert">
                {passwordError}
              </p>
            )}
            <FormActions
              dirty={!!(currentPassword || newPassword || confirmPassword)}
              pending={changePassword.isPending}
              submitLabel={t("security.changePassword")}
              status={
                <SaveStatus
                  dirty={!!(currentPassword || newPassword || confirmPassword)}
                  pending={changePassword.isPending}
                  saved={changePassword.isSuccess}
                  error={!!passwordError}
                  idle={t("security.passwordIdle")}
                />
              }
            />
          </form>
        </Section>

        {!firstPassword && (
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
      </section>
    </AccountPage>
  );
}
