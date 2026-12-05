"use client";

import { Globe, Laptop, Monitor, Smartphone, Trash2 } from "lucide-react";

import { DateBadge } from "@/core/time/DateBadge";
import { Button } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { SaveStatus } from "@/core/ui/feedback/SaveStatus";
import { FormActions } from "@/core/ui/forms/FormActions";
import { Input } from "@/core/ui/forms/Input";
import { Section } from "@/core/ui/layout/Page";
import { Panel } from "@/core/ui/layout/Panel";

import "../account.css";
import { useSecuritySettings } from "../hooks/useSecuritySettings";
import { AccountPage } from "../layout/AccountPage";

const getDeviceIcon = (userAgent: string | null) => {
  if (!userAgent) return <Globe className="w-5 h-5" />;
  const ua = userAgent.toLowerCase();
  if (ua.includes("mobile") || ua.includes("android") || ua.includes("iphone")) {
    return <Smartphone className="w-5 h-5" />;
  }
  return <Monitor className="w-5 h-5" />;
};

export default function SecurityView() {
  const model = useSecuritySettings();
  const {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    passwordError,
    setPasswordError,
    changePassword,
    sessions,
    isLoading,
    isError,
    error,
    refetchSessions,
    revokeMutation,
    revokeMultipleMutation,
    currentSessionId,
    handleRevoke,
    handleRevokeAllOther,
    handleRevokeAll,
  } = model;
  return (
    <AccountPage title="Zabezpečení a relace">
      <section className="account-settings">
        <Section title="Změnit heslo" description="Nové heslo musí mít alespoň 12 znaků.">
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
                label="Současné heslo"
                className="sm:col-span-2"
                fieldWidth="standard"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                disabled={changePassword.isPending}
              />
              <Input
                label="Nové heslo"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={changePassword.isPending}
              />
              <Input
                label="Potvrzení nového hesla"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={changePassword.isPending}
              />
            </div>
            {passwordError && (
              <p className="text-sm text-(--color-destructive)" role="alert">
                {passwordError}
              </p>
            )}
            <FormActions
              pending={changePassword.isPending}
              submitLabel="Změnit heslo"
              status={
                <SaveStatus
                  dirty={!!(currentPassword || newPassword || confirmPassword)}
                  pending={changePassword.isPending}
                  saved={changePassword.isSuccess}
                  error={!!passwordError}
                  idle="Heslo změníte tlačítkem Změnit heslo."
                />
              }
            />
          </form>
        </Section>

        <Section
          title="Aktivní zařízení"
          description="Zkontrolujte přihlášení a odhlaste nepoužívaná zařízení."
          icon={<Laptop aria-hidden="true" />}
          actions={
            sessions && sessions.length > 0 ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRevokeAllOther}
                  disabled={
                    revokeMultipleMutation.isPending || sessions.length <= 1 || !currentSessionId
                  }
                  title={!currentSessionId ? "Aktuální relaci nelze bezpečně určit." : undefined}
                >
                  Odhlásit ostatní
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRevokeAll}
                  disabled={revokeMultipleMutation.isPending}
                >
                  Odhlásit vše
                </Button>
              </>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-(--section-gap)">
            {isLoading ? (
              <div className="flex flex-col gap-4">
                <Panel as="div" padded={false} className="h-20 w-full animate-pulse" />
                <Panel as="div" padded={false} className="h-20 w-full animate-pulse" />
              </div>
            ) : isError ? (
              <ErrorState
                error={error}
                title="Nastala chyba při načítání relací"
                onRetry={() => refetchSessions()}
              />
            ) : sessions?.length === 0 ? (
              <ErrorState
                title="Aktuální relaci se nepodařilo načíst"
                message="Jste přihlášeni, ale server nevrátil žádnou aktivní relaci. Zkuste seznam načíst znovu."
                action={
                  <Button variant="outline" size="sm" onClick={() => refetchSessions()}>
                    Načíst znovu
                  </Button>
                }
              />
            ) : (
              sessions?.map((session) => {
                const isCurrent = session.id === currentSessionId;
                return (
                  <Panel as="div" key={session.id} padded={false} className="session-card">
                    <div className="flex min-w-0 items-center gap-3 overflow-hidden sm:w-auto">
                      <div className="session-device-icon">
                        {getDeviceIcon(session.user_agent ?? null)}
                      </div>
                      <div className="flex flex-col overflow-hidden gap-1">
                        <h3 className="font-semibold" title={session.user_agent ?? undefined}>
                          {session.deviceName}
                        </h3>
                        <BadgeGroup>
                          {isCurrent && (
                            <Badge tone="info" className="session-current">
                              Tohle zařízení
                            </Badge>
                          )}
                          <Badge>{session.ip_address || "Neznámá IP adresa"}</Badge>
                          <DateBadge value={session.last_seen_at} label="Naposledy aktivní" />
                        </BadgeGroup>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRevoke(session.id)}
                      aria-label={`Odhlásit ${session.deviceName}`}
                      disabled={revokeMutation.isPending}
                      className="shrink-0 self-start sm:self-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Odhlásit
                    </Button>
                  </Panel>
                );
              })
            )}
          </div>
        </Section>
      </section>
    </AccountPage>
  );
}
