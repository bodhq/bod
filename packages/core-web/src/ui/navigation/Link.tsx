import type { ComponentProps } from "react";

import { Link as RouterLink } from "react-router";

import { Tooltip } from "../overlays/Tooltip";
import { ForwardIndicator } from "./ForwardIndicator";
import { useTouchIntent } from "./useLinkIntent";

// pro odkaz s vlastnim obsahem, pro standardni navigacni akci pouzij NavigationLink.
export function Link({
  title,
  href,
  tabIndex = 0,
  ...props
}: Omit<ComponentProps<typeof RouterLink>, "to"> & { href: string }) {
  return (
    <Tooltip label={title}>
      <RouterLink data-app-link="" to={href} tabIndex={tabIndex} {...props} />
    </Tooltip>
  );
}

// pro vstup do souvisejiciho oddilu, pro zmenu hodnoty pouzij ChoiceGroup.
export function SectionLink({
  href,
  children,
  prepareOnTouch = false,
}: Pick<ComponentProps<typeof Link>, "href" | "children"> & { prepareOnTouch?: boolean }) {
  const ref = useTouchIntent(prepareOnTouch ? href : undefined);
  return (
    <Link
      ref={ref}
      href={href}
      className="nav-link ui-section-link"
      title={typeof children === "string" ? children : undefined}
    >
      <span>{children}</span>
      <ForwardIndicator className="ui-section-indicator" />
    </Link>
  );
}
