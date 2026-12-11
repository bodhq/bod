import type { ComponentProps } from "react";

import { Link as RouterLink } from "react-router";

export function Link({
  href,
  tabIndex = 0,
  ...props
}: Omit<ComponentProps<typeof RouterLink>, "to"> & { href: string }) {
  return <RouterLink to={href} tabIndex={tabIndex} {...props} />;
}
