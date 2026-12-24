import { Suspense } from "react";
import { Outlet } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { ModuleLayout } from "../../ui/layout/Page";
import { accountPaths } from "../navigation";
import { AccountNavigation } from "./AccountNavigation";

const titles = {
  [accountPaths.profile]: "nav.profile",
  [accountPaths.security]: "security.title",
  [`${accountPaths.security}/mfa`]: "identity.mfa",
  [accountPaths.appearance]: "appearance.title",
  [accountPaths.system]: "system.title",
  [accountPaths.access]: "access.title",
} as const;

export function AccountPage() {
  const { t } = useTranslation();
  const path = usePathname();
  const params = useSearchParams();
  const section =
    path === accountPaths.system ? params.get("systemSection") : params.get("section");
  const contentKey = section ? `${path}:${section}` : path;
  return (
    <ModuleLayout
      title={t(titles[path as keyof typeof titles] ?? "nav.settings")}
      contentKey={contentKey}
      navigation={<AccountNavigation />}
    >
      <Suspense
        key={path === accountPaths.profile || path === accountPaths.security ? contentKey : path}
        fallback={<LoadingState />}
      >
        <Outlet />
      </Suspense>
    </ModuleLayout>
  );
}
