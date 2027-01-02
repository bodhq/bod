import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";

// pro vizualni identitu osoby, jmeno zobraz i textem.
export function Avatar({
  src,
  name,
  label,
  className,
}: {
  src?: string | null;
  name: string;
  label?: string;
  className?: string;
}) {
  const { i18n } = useTranslation();
  const [failedSource, setFailedSource] = useState<string>();
  return (
    <span
      className={cn("ui-avatar", className)}
      role="img"
      aria-label={label ?? name}
      aria-hidden={!label || undefined}
    >
      {src && failedSource !== src ? (
        <img src={src} alt="" onError={() => setFailedSource(src)} />
      ) : (
        name.slice(0, 1).toLocaleUpperCase(i18n.resolvedLanguage)
      )}
    </span>
  );
}
