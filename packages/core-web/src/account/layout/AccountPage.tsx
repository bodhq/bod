import { Suspense } from "react";
import { Outlet } from "react-router";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { ModuleLayout } from "../../ui/layout/Page";
import { SettingsPending } from "../../ui/layout/Settings";
import { accountPaths } from "../navigation";
import { AccountNavigation } from "./AccountNavigation";

const titles = {
  [accountPaths.profile]: "nav.profile",
  [accountPaths.security]: "security.title",
  [accountPaths.mfa]: "security.title",
  [accountPaths.appearance]: "appearance.title",
  [accountPaths.system]: "system.title",
  [accountPaths.access]: "access.title",
} as const;

export function AccountPage() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const path = usePathname();
  const params = useSearchParams();
  const section =
    path === accountPaths.system ? params.get("systemSection") : params.get("section");
  const contentKey = section ? `${path}:${section}` : path;
  return (
    <ModuleLayout
      showTitle
      title={t(titles[path as keyof typeof titles] ?? "nav.settings")}
      contentKey={contentKey}
      navigation={<AccountNavigation />}
    >
      <Suspense
        key={path === accountPaths.profile || path === accountPaths.security ? contentKey : path}
        fallback={
          <SettingsPending single={path === accountPaths.mfa || user?.must_change_password} />
        }
      >
        <Outlet />
      </Suspense>
    </ModuleLayout>
  );
}
