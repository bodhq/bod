import { useEffect, useRef } from "react";

import { i18n } from "../../i18n/runtime";
import { useSearchParams } from "../../routing/index";
import { toast } from "../../ui/feedback/toast";

/**
 * Zpracovává chyby vrácené v URL při přesměrování (např. vypršení relace).
 */
export function useLoginError() {
  const searchParams = useSearchParams();
  const shown = useRef(false);

  useEffect(() => {
    const errorParam = searchParams.get("error");
    if (errorParam === "unauthorized" && !shown.current) {
      shown.current = true;
      toast.error(i18n.t("auth.expired"));
    }
  }, [searchParams]);
}
