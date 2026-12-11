import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { identityApi, secondFactor, validSecondFactor } from "../../auth/identity-api";
import { replaceAuthUser } from "../../auth/session";
import { useAuthStore } from "../../auth/store";
import { downloadText } from "../../files/export";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { Button, ButtonLink } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Checkbox } from "../../ui/forms/Checkbox";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { Input } from "../../ui/forms/Input";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { AccountPage } from "../layout/AccountPage";

export function MfaView() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const router = useRouter();
  const [values, set] = useState({ password: "", factor: "" });
  const [action, setAction] = useState<"rotate" | "disable">("rotate");
  const [uri, setUri] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [relogin, setRelogin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<unknown>(null);
  const status = useQuery({
    queryKey: ["identity", "mfa"],
    queryFn: ({ signal }) => identityApi.status(signal),
  });
  const finishSession = async () => {
    await replaceAuthUser(client, null, useAuthStore.getState().sessionVersion);
    router.replace("/login");
  };
  const save = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (!status.data || status.isFetching) return;
      if (!status.data.enabled && !uri) {
        const result = await identityApi.enroll({ password: values.password });
        setUri(result.provisioning_uri);
      } else if (!status.data.enabled) {
        const result = await identityApi.confirm({ password: values.password, otp: values.factor });
        await client.cancelQueries();
        setCodes(result.codes);
        setRelogin(true);
        set({ password: "", factor: "" });
        setUri("");
      } else if (action === "rotate") {
        const result = await identityApi.rotate({
          password: values.password,
          ...secondFactor(values.factor),
        });
        setCodes(result.codes);
        set({ password: "", factor: "" });
      } else {
        await identityApi.disable({ password: values.password, ...secondFactor(values.factor) });
        set({ password: "", factor: "" });
        await finishSession();
      }
    },
  });
  useUnsavedChanges(codes.length > 0 || !!uri || save.isPending);
  const secret = uri ? (new URL(uri).searchParams.get("secret") ?? "") : "";
  const valid =
    !!values.password &&
    ((!status.data?.enabled && !uri) ||
      (uri ? /^\d{6}$/.test(values.factor) : validSecondFactor(values.factor)));
  const label = !status.data?.enabled
    ? uri
      ? "identity.confirm"
      : "identity.enable"
    : action === "rotate"
      ? "identity.rotate"
      : "identity.disable";
  return (
    <AccountPage title={t("identity.mfa")}>
      <Panel className="ui-stack">
        <PanelHeader title={codes.length ? t("identity.codes") : t("identity.mfa")} />
        {codes.length ? (
          <>
            <p>{t("identity.codesHint")}</p>
            <ul className="ui-plain-list">
              {codes.map((code) => (
                <li key={code}>
                  <code>{code}</code>
                </li>
              ))}
            </ul>
            <div className="page-actions">
              <Button
                variant="secondary"
                onClick={() =>
                  downloadText(
                    "bod-recovery-codes.txt",
                    codes.join("\n"),
                    "text/plain;charset=utf-8",
                  )
                }
              >
                {t("identity.downloadCodes")}
              </Button>
            </div>
            <Checkbox
              label={t("identity.savedCodes")}
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />
            <div className="page-actions">
              <Button
                disabled={!acknowledged}
                onClick={async () => {
                  if (!acknowledged) return;
                  if (relogin) await finishSession();
                  else {
                    setCodes([]);
                    setAcknowledged(false);
                    save.reset();
                    await status.refetch();
                  }
                }}
              >
                {t("identity.finish")}
              </Button>
            </div>
          </>
        ) : status.isPending ? (
          <LoadingState />
        ) : status.isError ? (
          <ErrorState error={status.error} onRetry={status.refetch} />
        ) : (
          <>
            <p>{t(status.data.enabled ? "identity.enabled" : "identity.disabled")}</p>
            {status.data.enabled && (
              <>
                <p>{t("identity.remaining", { count: status.data.remaining_recovery_codes })}</p>
                <ChoiceGroup
                  stretch={false}
                  label={t("identity.mfa")}
                  value={action}
                  onChange={setAction}
                  disabled={save.isPending}
                  options={[
                    { value: "rotate", label: t("identity.rotate") },
                    { value: "disable", label: t("identity.disable") },
                  ]}
                />
              </>
            )}
            <p>{t("identity.reloginHint")}</p>
            <form
              className="ui-stack"
              onSubmit={(event) => {
                event.preventDefault();
                if (valid && !save.isPending) save.mutate();
              }}
            >
              <fieldset className="ui-stack" disabled={save.isPending}>
                <Input
                  required
                  label={t("security.currentPassword")}
                  type="password"
                  autoComplete="current-password"
                  value={values.password}
                  onChange={(event) => set({ ...values, password: event.target.value })}
                />
                {uri && (
                  <>
                    <p>{t("identity.enrollHint")}</p>
                    <Input readOnly label={t("identity.secret")} type="password" value={secret} />
                    <div className="page-actions">
                      <Button
                        variant="secondary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(secret);
                            setCopied(true);
                            setCopyError(null);
                          } catch {
                            setCopyError(new Error(t("identity.copyFailed")));
                          }
                        }}
                      >
                        {t(copied ? "identity.copied" : "identity.copy")}
                      </Button>
                    </div>
                  </>
                )}
                {(uri || status.data.enabled) && (
                  <Input
                    label={t("identity.factor")}
                    required
                    value={values.factor}
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={100}
                    onChange={(event) => set({ ...values, factor: event.target.value.trim() })}
                  />
                )}
                <div className="page-actions">
                  <Button
                    type="submit"
                    tone={status.data.enabled && action === "disable" ? "danger" : undefined}
                    disabled={!valid || status.isFetching}
                    isLoading={save.isPending}
                  >
                    {t(label)}
                  </Button>
                  <ButtonLink
                    variant="secondary"
                    href="/app/settings/security"
                    onClick={(event) => {
                      if (save.isPending) event.preventDefault();
                    }}
                  >
                    {t("common.back")}
                  </ButtonLink>
                </div>
              </fieldset>
              {save.isError && <ErrorState error={save.error} />}
              {copyError != null && <ErrorState error={copyError} />}
            </form>
          </>
        )}
      </Panel>
    </AccountPage>
  );
}
