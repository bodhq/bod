import type * as React from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";

export function Logo({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  useModuleTranslation("core");
  return (
    <svg
      width="270"
      height="160"
      viewBox="0 0 270 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={moduleI18n.t("core:copy.bodLogo")}
      className={cn("ui-logo", className)}
      {...props}
    >
      <title>{moduleI18n.t("core:copy.bodLogo")}</title>
      <image className="ui-logo-light" href="/brand/logo-black.svg" width="270" height="160" />
      <image className="ui-logo-dark" href="/brand/logo-white.svg" width="270" height="160" />
    </svg>
  );
}
