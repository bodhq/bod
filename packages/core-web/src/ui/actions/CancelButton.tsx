import type { ButtonProps } from "./Button";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "./Button";

// zahozeni rozpracovanych zmen ma vsude stejny vyznam i ton
// pro zruseni uprav predej dirty, pro pouhy navrat pouzij NavigationLink.
export function CancelButton({
  dirty = false,
  children,
  ...props
}: Omit<ButtonProps, "variant" | "tone" | "type"> & { dirty?: boolean }) {
  const { t } = useTranslation();
  return (
    <Button {...props} variant="secondary" tone={dirty ? "danger" : undefined}>
      {children ?? t(dirty ? "records.discardAction" : "common.cancel")}
    </Button>
  );
}
