import type { ComponentProps } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Input } from "../../ui/forms/Input";
import { factorMaxLength } from "../validations";

// pro zadani overovaciho kodu, zachovej moznost vlozit cely kod.
export function CodeInput(props: ComponentProps<typeof Input>) {
  return <Input autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} {...props} />;
}

// pro zvolenou metodu druheho faktoru, pro heslo pouzij samostatne pole.
export function FactorInput(props: ComponentProps<typeof Input>) {
  const { t } = useTranslation();
  return <CodeInput label={t("identity.factor")} maxLength={factorMaxLength} {...props} />;
}
