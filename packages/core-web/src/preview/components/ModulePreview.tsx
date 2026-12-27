import type { FrontendModule } from "../../modules/contracts";

import { Fragment, type ReactNode, Suspense } from "react";
import { Route, Routes, useLocation, useSearchParams } from "react-router";

import { useAuthUser } from "../../auth/store";
import { AppShell } from "../../shell/components/AppShell";
import { HOME_NAVIGATION } from "../../shell/navigation";
import { Page } from "../../ui/layout/Page";

// verejny vstup pro nahled jedne agendy uvnitr poskytovatelu a smerovace hostitele
export function ModulePreview({
  module,
  loading,
  blocked,
  missing,
}: {
  module: FrontendModule;
  loading: boolean;
  blocked: ReactNode;
  missing: ReactNode;
}) {
  const user = useAuthUser();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const can = (permission: string) => user?.permissions?.includes(permission) ?? false;
  const allowed = !!user && module.canAccess(can, user.active_role);
  const Provider = module.provider ?? Fragment;
  const Loading = module.loading;
  const breadcrumbs = allowed
    ? module.breadcrumbs?.(pathname, params, module.resources, can, user.active_role)
    : undefined;
  return (
    <AppShell navigation={[...HOME_NAVIGATION, module.navigation]} breadcrumbs={breadcrumbs}>
      {!allowed ? (
        <Page>{blocked}</Page>
      ) : loading ? (
        <Loading />
      ) : (
        <Suspense fallback={<Loading />}>
          <Provider>
            <Routes>
              {module.pages.map(({ path, component: View }) => (
                <Route key={path} path={path} element={<View />} />
              ))}
              <Route path="*" element={<Page>{missing}</Page>} />
            </Routes>
          </Provider>
        </Suspense>
      )}
    </AppShell>
  );
}
