import { useTranslation } from "../../i18n/runtime";
import { Input } from "../../ui/forms/Input";
import { FactorInput } from "./CodeInput";

type Verification = {
  password: string;
  setPassword: (value: string) => void;
  factor: string;
  setFactor: (value: string) => void;
};

// pro overeni identity, predavej jen dostupne metody.
export function VerificationFields({
  model,
  mfa,
  disabled,
}: {
  model: Verification;
  mfa: boolean;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Input
        required
        type="password"
        autoComplete="current-password"
        label={t("security.currentPassword")}
        value={model.password}
        disabled={disabled}
        onChange={(event) => model.setPassword(event.target.value)}
      />
      {mfa && (
        <FactorInput
          description={t("identity.factorHint")}
          required
          value={model.factor}
          disabled={disabled}
          onChange={(event) => model.setFactor(event.target.value.trim())}
        />
      )}
    </>
  );
}
