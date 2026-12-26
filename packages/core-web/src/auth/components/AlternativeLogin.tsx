import type { useAlternativeLogin } from "../hooks/useAlternativeLogin";
import type { useLoginMethods } from "../hooks/useLoginMethods";

import { Fingerprint, Mail, MonitorSmartphone, School } from "lucide-react";
import { useId, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { QrCode } from "../../ui/visuals/QrCode";
import { deviceApprovalUrl } from "../device-approval";
import { useDeviceApproval } from "../hooks/useDeviceApproval";
import { useStepFocus } from "../hooks/useStepFocus";
import { AuthForm, AuthStep } from "./AuthForm";
import { FactorInput } from "./CodeInput";

type Model = ReturnType<typeof useAlternativeLogin>;
type Methods = ReturnType<typeof useLoginMethods>;

// pro prihlaseni pristupovym klicem, ponech dostupnou i nahradni metodu.
export function PasskeyButton({ model, disabled }: { model: Model; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      title={t("methods.platforms")}
      disabled={disabled || model.action.isPending}
      isLoading={model.action.isPending && model.action.variables === "passkey"}
      onClick={() => model.action.mutate("passkey")}
    >
      <Fingerprint aria-hidden="true" />
      {t("methods.passkey")}
    </Button>
  );
}

export function AlternativeLogin({ model, methods }: { model: Model; methods: Methods }) {
  const { t } = useTranslation();
  const feedback = useId();
  const field = useRef<HTMLInputElement>(null);
  const { step, action, message, show, value, setValue, device } = model;
  const busy = action.isPending;
  useStepFocus(step, () => field.current?.focus(), busy);
  const back = (
    <NavigationButton size="default" disabled={busy} onClick={() => show("password")}>
      {t("identity.otherAccount")}
    </NavigationButton>
  );
  if (step === "choice" || step === "sent" || step === "restart" || step === "password") {
    return (
      <AuthStep alternatives={back}>
        <div className="login-form">
          <FormFeedback
            error={message}
            hint={t(
              step === "sent"
                ? "methods.sent"
                : step === "restart"
                  ? "methods.retry"
                  : "methods.choose",
            )}
          />
          {step === "choice" && (
            <div className="login-fields">
              {methods.passkey && <PasskeyButton model={model} />}
              {methods.school && (
                <Button
                  disabled={busy}
                  variant="secondary"
                  onClick={() => action.mutate("redirect")}
                >
                  <School aria-hidden="true" />
                  {t("methods.school")}
                </Button>
              )}
              {methods.email && (
                <Button disabled={busy} variant="secondary" onClick={() => show("email")}>
                  <Mail aria-hidden="true" />
                  {t("methods.email")}
                </Button>
              )}
              <Button disabled={busy} variant="secondary" onClick={() => show("device")}>
                <MonitorSmartphone aria-hidden="true" />
                {t("methods.device")}
              </Button>
            </div>
          )}
        </div>
      </AuthStep>
    );
  }
  if (step === "waiting") {
    return (
      <AuthStep alternatives={back}>
        {device && <DeviceLogin device={device} action={action} message={message} />}
      </AuthStep>
    );
  }
  const labels = {
    email: ["methods.emailHint", "methods.send"],
    device: ["methods.deviceHint", "methods.showCode"],
    factor: ["identity.factorHint", "identity.verifyLogin"],
    school: ["methods.schoolHint", "auth.signIn"],
    link: ["methods.linkHint", "auth.signIn"],
  } as const;
  const [hint, submit] = labels[step];
  const props = {
    value,
    ref: field,
    required: true,
    reserveErrors: model.fieldErrors,
    error: model.fieldError,
    "aria-describedby": model.fieldError ? undefined : feedback,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValue(event.target.value),
  };
  return (
    <AuthForm
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (model.validate()) action.mutate(step);
        else field.current?.focus();
      }}
      pending={busy}
      clearError={action.isError ? action.reset : undefined}
      feedback={{ id: feedback, hint: t(hint), error: message }}
      submitLabel={t(submit)}
      alternatives={back}
    >
      {(step === "email" || step === "device" || step === "factor") && (
        <div className="login-credentials">
          {step === "email" && (
            <Input {...props} type="email" autoComplete="email" label={t("identity.email")} />
          )}
          {step === "device" && (
            <Input
              {...props}
              autoComplete="username"
              autoCapitalize="none"
              label={t("auth.username")}
            />
          )}
          {step === "factor" && <FactorInput {...props} />}
        </div>
      )}
    </AuthForm>
  );
}

function DeviceLogin({
  device,
  action,
  message,
}: Pick<Model, "action" | "message"> & { device: NonNullable<Model["device"]> }) {
  const { t } = useTranslation();
  const finish = () => action.mutate("waiting");
  const statusFailed = useDeviceApproval(device.ticket, action.isPending || action.isError, finish);
  return (
    <div className="login-form">
      <FormFeedback hint={t("methods.codeHint")} error={message} />
      <div className="login-device">
        <div className="ui-qr-frame">
          <QrCode
            value={deviceApprovalUrl(device.code)}
            size={224}
            label={t("methods.qrLabel")}
            unavailable={t("methods.qrUnavailable")}
          />
        </div>
        <strong role="status">{device.code}</strong>
      </div>
      {statusFailed || action.isError ? (
        <Button disabled={action.isPending} onClick={finish}>
          {t("methods.done")}
        </Button>
      ) : (
        <p role="status" className="login-device-status">
          {t(action.isPending ? "methods.finishing" : "methods.awaiting")}
        </p>
      )}
    </div>
  );
}
