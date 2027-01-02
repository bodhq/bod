import { useTranslation } from "../../i18n/runtime";
import { FormFeedback } from "../forms/FormFeedback";

// viditelna zpetna vazba patri prubehu a vysledku ulozeni
// pro prubeh a vysledek ulozeni, pro prvni nacteni pouzij LoadingState.
export function SaveStatus({
  id,
  dirty = false,
  pending = false,
  saved = false,
  error = false,
  idle,
}: {
  id?: string;
  dirty?: boolean;
  pending?: boolean;
  saved?: boolean;
  error?: unknown;
  idle?: string;
}) {
  const { t } = useTranslation();
  const confirmed = saved && !dirty && !pending && !error;
  return (
    <FormFeedback
      id={id}
      hint={idle}
      error={pending ? null : error}
      fallback={t("save.error")}
      status={pending ? t("save.pending") : confirmed ? t("save.saved") : undefined}
      saved={confirmed}
    />
  );
}
