import type { User } from "./api";

export const authPaths = {
  login: "/login",
  reset: "/password-reset",
  activate: "/activate",
  security: "/app/settings/security",
  mfa: "/app/settings/security/mfa",
  home: "/app",
} as const;

export function loginDestination(user: User, returnTo?: unknown) {
  if (user.must_change_password) return authPaths.security;
  if (user.mfa_setup_required) return authPaths.mfa;
  if (typeof returnTo !== "string" || !returnTo.startsWith(authPaths.home)) return authPaths.home;
  const target = new URL(returnTo, window.location.origin);
  return target.origin === window.location.origin &&
    (target.pathname === authPaths.home || target.pathname.startsWith(`${authPaths.home}/`))
    ? target.pathname + target.search + target.hash
    : authPaths.home;
}
