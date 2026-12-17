import { Download } from "lucide-react";
import { useState } from "react";

import { downloadText } from "../../files/export";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Checkbox } from "../../ui/forms/Checkbox";

export function RecoveryCodes({
  codes,
  relogin,
  onFinish,
}: {
  codes: string[];
  relogin: boolean;
  onFinish: () => void;
}) {
  const { t } = useTranslation();
  const [acknowledged, setAcknowledged] = useState(false);
  return (
    <>
      {!relogin && <p role="status">{t("identity.replacedCodes")}</p>}
      <ul className="account-recovery-codes" aria-label={t("identity.codes")}>
        {codes.map((code) => (
          <li key={code}>
            <code dir="ltr">{code}</code>
          </li>
        ))}
      </ul>
      <div className="page-actions">
        <Button
          variant="secondary"
          onClick={() =>
            downloadText("bod-recovery-codes.txt", codes.join("\n"), "text/plain;charset=utf-8")
          }
        >
          <Download size={16} aria-hidden="true" />
          {t("identity.downloadCodes")}
        </Button>
      </div>
      <Checkbox
        label={t("identity.savedCodes")}
        checked={acknowledged}
        onChange={(event) => setAcknowledged(event.target.checked)}
      />
      <div className="page-actions">
        <Button disabled={!acknowledged} onClick={onFinish}>
          {t(relogin ? "identity.signInAgain" : "identity.finish")}
        </Button>
      </div>
    </>
  );
}
