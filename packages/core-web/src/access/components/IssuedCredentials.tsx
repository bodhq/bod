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
  accounts: { username: string; password: string }[];
  onDismiss: () => void;
  onDownload?: () => void;
}) {
  const { t } = useTranslation();
  const [copyFailed, setCopyFailed] = useState(false);
  if (!accounts.length) return null;
  const download = () => {
    const csvEscape = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [
      [t("access.csvUsername"), t("access.csvPassword")].map(csvEscape).join(";"),
      ...accounts.map(({ username, password }) => [username, password].map(csvEscape).join(";")),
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
        title={t("access.credentialsReady")}
        description={t("access.credentialsDescription")}
      />
      <ul className="divide-y divide-(--color-border)">
        {accounts.map(({ username, password }) => (
          <li key={username} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="wrap-anywhere text-sm font-semibold">{username}</p>
              <code className="mt-1 block break-all text-sm">{password}</code>
            </div>
            <Button
              variant="secondary"
              size="sm"
              aria-label={t("access.copyPassword", { username })}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(password);
                  setCopyFailed(false);
                  toast.success(t("access.passwordCopied", { username }));
                } catch {
                  setCopyFailed(true);
                }
              }}
            >
              {t("access.copy")}
            </Button>
          </li>
        ))}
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
