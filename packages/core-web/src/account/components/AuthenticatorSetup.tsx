import type { QRCodeSVG } from "qrcode.react";
import type { ComponentProps, ComponentType } from "react";

import { Check, Copy, KeyRound, QrCode as QrIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { NavigationButton } from "../../ui/navigation/NavigationButton";

function QrUnavailable() {
  const { t } = useTranslation();
  return (
    <p role="alert" className="field-error">
      {t("identity.qrUnavailable")}
    </p>
  );
}

const QrCode = lazy<ComponentType<ComponentProps<typeof QRCodeSVG>>>(() =>
  import("qrcode.react")
    .then(({ QRCodeSVG }) => ({ default: QRCodeSVG }))
    .catch(() => ({ default: QrUnavailable })),
);

export function AuthenticatorSetup({
  enrollment,
  factor,
  onChange,
  error,
}: {
  enrollment: { uri: string; secret: string };
  factor: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const [manual, setManual] = useState(false);
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const otp = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (error) otp.current?.select();
  }, [error]);
  const alternate = t(manual ? "identity.showQr" : "identity.manual");
  const copyLabel = t(copy === "done" ? "identity.copied" : "identity.copy");
  return (
    <div className="account-pairing">
      <div className="account-pairing-method">
        {manual ? (
          <div className="ui-stack">
            <p className="field-description">{t("identity.secret")}</p>
            <code className="account-setup-key" dir="ltr">
              {enrollment.secret.match(/.{1,4}/g)?.map((part, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: skupiny klice se mohou opakovat a maji pevne poradi
                <span key={index}>{part}</span>
              ))}
            </code>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(enrollment.secret);
                  setCopy("done");
                } catch {
                  setCopy("failed");
                }
              }}
            >
              {copy === "done" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              <span aria-live="polite">{copyLabel}</span>
            </Button>
            {copy === "failed" && (
              <p className="field-error" role="alert">
                {t("identity.copyFailed")}
              </p>
            )}
          </div>
        ) : (
          <div className="account-qr">
            <Suspense fallback={<LoadingState layout="inline" />}>
              <QrCode
                value={enrollment.uri}
                size={224}
                level="M"
                marginSize={4}
                role="img"
                aria-label={t("identity.qrLabel")}
              />
            </Suspense>
          </div>
        )}
      </div>
      <div className="ui-stack">
        <div className="ui-stack" data-compact="true">
          <p className="field-description" aria-live="polite">
            {t(manual ? "identity.manualHint" : "identity.enrollHint")}
          </p>
          <div className="page-actions">
            <NavigationButton
              size="default"
              aria-label={alternate}
              onClick={() => {
                setManual(!manual);
                setCopy("idle");
              }}
            >
              {manual ? (
                <QrIcon size={16} aria-hidden="true" />
              ) : (
                <KeyRound size={16} aria-hidden="true" />
              )}
              {alternate}
            </NavigationButton>
          </div>
        </div>
        <Input
          ref={otp}
          label={t("identity.otp")}
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          dir="ltr"
          spellCheck={false}
          error={error}
          value={factor}
          onChange={(event) => {
            const next = event.target.value.replace(/[\s-]/g, "");
            if (/^\d{0,6}$/.test(next)) onChange(next);
          }}
        />
      </div>
    </div>
  );
}
