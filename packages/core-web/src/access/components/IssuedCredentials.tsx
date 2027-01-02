import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { toast } from "../../ui/feedback/toast";
import { Panel, PanelHeader } from "../../ui/layout/Panel";

// pro predani prave vydanych udaju, nevkladej do trvaleho prehledu.
export function IssuedCredentials({
  accounts,
  onDismiss,
  onDownload,
}: {
  accounts: (
    | { username: string; password: string }
    | { username: string; activationCode: string; expiresAt: string }
  )[];
  onDismiss: () => void;
  onDownload?: () => void;
}) {
  const { t } = useTranslation();
  const [copyFailed, setCopyFailed] = useState(false);
  if (!accounts.length) return null;
  const invitations = accounts.some((item) => "activationCode" in item);
  const passwords = accounts.some((item) => "password" in item);
  const download = () => {
    const csvEscape = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [
      [
        t("access.csvUsername"),
        ...(invitations ? [t("access.code"), t("access.expiry")] : []),
        ...(passwords ? [t("access.csvPassword")] : []),
      ]
        .map(csvEscape)
        .join(";"),
      ...accounts.map((item) =>
        [
          item.username,
          ...(invitations
            ? "activationCode" in item
              ? [item.activationCode, item.expiresAt]
              : ["", ""]
            : []),
          ...(passwords ? ["password" in item ? item.password : ""] : []),
        ]
          .map(csvEscape)
          .join(";"),
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = t("access.csvFilename");
    link.click();
    onDownload?.();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <Panel as="section" className="ui-stack" aria-label={t("access.credentials")}>
      <PanelHeader
        title={t(invitations ? "access.credentials" : "access.credentialsReady")}
        description={invitations ? t("access.activationHint") : t("access.credentialsDescription")}
      />
      <ul>
        {accounts.map((item) => {
          const { username } = item;
          const activation = "activationCode" in item;
          const secret = activation ? item.activationCode : item.password;
          return (
            <li key={username} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="wrap-anywhere text-sm font-semibold">{username}</p>
                <code className="mt-1 block break-all text-sm">{secret}</code>
                {activation ? (
                  <p className="text-sm">
                    {t("access.validUntil", { date: new Date(item.expiresAt).toLocaleString() })}
                  </p>
                ) : (
                  invitations && <p>{t("access.csvPassword")}</p>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                aria-label={t(activation ? "access.copyCode" : "access.copyPassword", { username })}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secret);
                    setCopyFailed(false);
                    toast.success(
                      t(activation ? "access.codeCopied" : "access.passwordCopied", { username }),
                    );
                  } catch {
                    setCopyFailed(true);
                  }
                }}
              >
                {t("access.copy")}
              </Button>
            </li>
          );
        })}
      </ul>
      {copyFailed && <ErrorState message={t("access.copyError")} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={download}>
          {t("access.downloadCsv")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setCopyFailed(false);
            onDismiss();
          }}
        >
          {t("access.hideCredentials")}
        </Button>
      </div>
    </Panel>
  );
}
