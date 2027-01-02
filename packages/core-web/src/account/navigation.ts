import { LockKeyhole, Palette, Settings2, ShieldUser, UserRound } from "lucide-react";

import { authPaths } from "../auth/routes";

export const accountPaths = {
  root: "/app/settings",
  profile: "/app/settings/profile",
  security: authPaths.security,
  mfa: authPaths.mfa,
  appearance: "/app/settings/appearance",
  system: "/app/settings/system",
  access: "/app/settings/access",
  notifications: "/app/notifications",
} as const;

export const accountPages = [
  {
    href: accountPaths.profile,
    key: "nav.profile",
    mobileKey: "nav.profileShort",
    icon: UserRound,
  },
  {
    href: accountPaths.security,
    key: "nav.security",
    mobileKey: "nav.securityShort",
    icon: LockKeyhole,
  },
  {
    href: accountPaths.appearance,
    key: "nav.appearance",
    mobileKey: "nav.appearanceShort",
    icon: Palette,
  },
  {
    href: accountPaths.system,
    key: "system.title",
    icon: Settings2,
    permissions: ["school.manage", "roles.manage", "audit.read"],
  },
  {
    href: accountPaths.access,
    key: "nav.access",
    mobileKey: "nav.accessShort",
    icon: ShieldUser,
    permissions: ["users.manage", "roles.manage", "audit.read"],
  },
] as const;
