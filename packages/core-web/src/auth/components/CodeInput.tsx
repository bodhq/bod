import type { ComponentProps } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Input } from "../../ui/forms/Input";
import { factorMaxLength } from "../validations";

export function CodeInput(props: ComponentProps<typeof Input>) {
  return <Input autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} {...props} />;
}

export function FactorInput(props: ComponentProps<typeof Input>) {
  const { t } = useTranslation();
  return <CodeInput label={t("identity.factor")} maxLength={factorMaxLength} {...props} />;
}
