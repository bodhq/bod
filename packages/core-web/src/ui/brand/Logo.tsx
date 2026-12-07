import type * as React from "react";

import { cn } from "../../utils";

export function Logo({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="270"
      height="160"
      viewBox="0 0 270 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="bod logo"
      className={cn("ui-logo", className)}
      {...props}
    >
      <title>bod logo</title>
      <image className="ui-logo-light" href="/brand/logo-black.svg" width="270" height="160" />
      <image className="ui-logo-dark" href="/brand/logo-white.svg" width="270" height="160" />
    </svg>
  );
}
