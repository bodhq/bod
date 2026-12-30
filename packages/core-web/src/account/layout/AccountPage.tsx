import { Suspense } from "react";
import { Outlet } from "react-router";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { ModuleLayout } from "../../ui/layout/Page";
import { SettingsPending } from "../../ui/layout/Settings";
import { accountPaths } from "../navigation";
import { AccountNavigation } from "./AccountNavigation";

const headings = {
  [accountPaths.profile]: { titleKey: "nav.profile", descriptionKey: "account.profileHint" },
  [accountPaths.security]: { titleKey: "security.title", descriptionKey: "account.securityHint" },
  [accountPaths.mfa]: { titleKey: "security.title", descriptionKey: "account.mfaHint" },
  [accountPaths.appearance]: {
    titleKey: "appearance.title",
    descriptionKey: "account.appearanceHint",
  },
  [accountPaths.system]: { titleKey: "system.title", descriptionKey: "account.systemHint" },
  [accountPaths.access]: { titleKey: "access.title", descriptionKey: "account.accessHint" },
} as const;

export function AccountPage() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const path = usePathname();
  const heading = headings[path as keyof typeof headings];
  const params = useSearchParams();
  const section =
    path === accountPaths.system ? params.get("systemSection") : params.get("section");
  const contentKey = section ? `${path}:${section}` : path;
  return (
    <ModuleLayout
      showTitle
      title={t(heading?.titleKey ?? "nav.settings")}
      description={heading && t(heading.descriptionKey)}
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
