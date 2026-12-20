import { useMemo } from "react";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { NavList } from "../../ui/navigation/NavList";
import "../account.css";
import { accountPages, accountPaths } from "../navigation";

export function useAccountNavigation() {
  const { t } = useTranslation();
  const user = useAuthUser();
  return useMemo(
    () =>
      accountPages
        .filter((page) => {
          if (user?.must_change_password) return page.href === accountPaths.security;
          return (
            !("permissions" in page) ||
            page.permissions.some((permission) => user?.permissions?.includes(permission))
          );
        })
        .map(({ key, href, icon }) => ({ title: t(key), href, icon })),
    [user, t],
  );
}

export function AccountNavigation() {
  const { t } = useTranslation();
  const items = useAccountNavigation();
  return <NavList items={items} orientation="horizontal" ariaLabel={t("nav.settings")} />;
}
