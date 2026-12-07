import { Loader2 } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";

export function LoadingState({ children }: { children?: string }) {
  const { t } = useTranslation();
  return (
    <p className="ui-loading" role="status">
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      {children ?? t("common.loading")}
    </p>
  );
}
