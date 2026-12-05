import type { ComponentProps } from "react";

import { useMemo, useRef } from "react";
import { BrowserRouter, Link as RouterLink, useLocation, useNavigate } from "react-router";

export { BrowserRouter };

export function usePathname() {
  return useLocation().pathname;
}

export function useSearchParams() {
  const { search } = useLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useRouter() {
  const navigate = useNavigate();
  const current = useRef(navigate);
  current.current = navigate;
  return useMemo(
    () => ({
      push: (href: string, options?: { scroll?: boolean }) =>
        current.current(href, { preventScrollReset: options?.scroll === false }),
      replace: (href: string, options?: { scroll?: boolean }) =>
        current.current(href, { replace: true, preventScrollReset: options?.scroll === false }),
      back: () => current.current(-1),
    }),
    [],
  );
}

export function Link({
  href,
  ...props
}: Omit<ComponentProps<typeof RouterLink>, "to"> & { href: string }) {
  return <RouterLink to={href} {...props} />;
}
