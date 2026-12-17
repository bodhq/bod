import type { ComponentProps } from "react";

import { ArrowRight } from "lucide-react";
import { Link as RouterLink } from "react-router";

export function Link({
  href,
  tabIndex = 0,
  ...props
}: Omit<ComponentProps<typeof RouterLink>, "to"> & { href: string }) {
  return <RouterLink to={href} tabIndex={tabIndex} {...props} />;
}

export function SectionLink({
  href,
  children,
}: Pick<ComponentProps<typeof Link>, "href" | "children">) {
  return (
    <Link href={href} className="nav-link ui-section-link">
      {children}
      <ArrowRight aria-hidden="true" />
    </Link>
  );
}
