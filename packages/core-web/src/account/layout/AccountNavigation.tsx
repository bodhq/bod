import { Palette, ShieldCheck, UserRound } from "lucide-react";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { type NavItem, NavList } from "../../ui/navigation/NavList";
import "../account.css";

export function AccountNavigation() {
  const { t } = useTranslation();
  const accountItems: NavItem[] = [
    { title: t("nav.profile"), href: "/app/settings/profile", icon: UserRound },
    { title: t("nav.security"), href: "/app/settings/security", icon: ShieldCheck },
    { title: t("nav.appearance"), href: "/app/settings/appearance", icon: Palette },
  ];
  const user = useAuthUser();
  const canManageAccess = user?.permissions?.some((permission) =>
    ["users.manage", "roles.manage", "audit.read"].includes(permission),
  );
  const items = user?.must_change_password
    ? accountItems.filter((item) => item.href.endsWith("/security"))
    : [
        ...accountItems,
        ...(canManageAccess
          ? [{ title: t("nav.access"), href: "/app/settings/access", icon: ShieldCheck }]
          : []),
      ];
  return <NavList items={items} orientation="horizontal" ariaLabel={t("nav.settings")} />;
}
