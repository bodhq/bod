import { type SVGProps, useId } from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

// pro znacku aplikace, zachovej pomer stran a neorezavej ji zaoblenim.
export function Logo({
  className,
  inline = false,
  ...props
}: SVGProps<SVGSVGElement> & { inline?: boolean }) {
  useModuleTranslation("core");
  const maskId = useId();
  const label = moduleI18n.t(inline ? "core:copy.bod" : "core:copy.bodLogo");
  return (
    <Tooltip
      label={label}
      disabled={props["aria-hidden"] === "true" || props["aria-hidden"] === true}
    >
      <svg
        width="270"
        height="160"
        viewBox="0 0 270 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={label}
        className={cn("ui-logo", inline && "ui-logo-inline", className)}
        {...props}
      >
        {inline ? (
          <>
            <mask id={maskId}>
              <image href="/brand/logo-white.svg" width="270" height="160" />
            </mask>
            <rect width="270" height="160" fill="currentColor" mask={`url(#${maskId})`} />
          </>
        ) : (
          <>
            <image
              className="ui-logo-light"
              href="/brand/logo-black.svg"
              width="270"
              height="160"
            />
            <image className="ui-logo-dark" href="/brand/logo-white.svg" width="270" height="160" />
          </>
        )}
      </svg>
    </Tooltip>
  );
}
