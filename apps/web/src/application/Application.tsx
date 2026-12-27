import {
  AccessView,
  AccountPage,
  AppearanceView,
  AuthScene,
  accountPaths,
  authPaths,
  LoginView,
  MfaRecoveryView,
  MfaView,
  NotificationsView,
  PasswordResetView,
  ProfileView,
  RecoveryPage,
  SecurityView,
  SystemView,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { lazy, useState } from "react";
import { matchPath, Navigate, Route, Routes, useMatch } from "react-router";

import { useModules } from "./catalog";
import "./i18n";
import { ModuleProvider } from "./ModuleProvider";
import Overview from "./overview/views/OverviewView";
import { NotFoundView } from "./views/NotFoundView";

const ModuleLibrary = lazy(() => import("./module-library/views/ModuleLibrary"));

function Protected() {
  // po aktivaci server ukonci relaci, na ulozeni kodu proto nechame jen tuto obrazovku
  const [codes, setCodes] = useState<string[]>();
  if (codes) return <MfaRecoveryView codes={codes} />;
  return (
    <ModuleProvider>
      <AgendaRoutes onEnrollment={setCodes} />
    </ModuleProvider>
  );
}

function AgendaRoutes({ onEnrollment }: { onEnrollment: (codes: string[]) => void }) {
  const { t } = useTranslation("application");
  const modules = useModules();
  const can = usePermissions();
  const user = useAuthUser();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  return (
    <Routes>
      <Route path={authPaths.home} element={<Overview />} />
      <Route path={accountPaths.notifications} element={<NotificationsView />} />
      <Route path={accountPaths.root} element={<Navigate to={accountPaths.profile} replace />} />
      <Route element={<AccountPage />}>
        <Route path={accountPaths.profile} element={<ProfileView />} />
        <Route path={accountPaths.appearance} element={<AppearanceView />} />
        <Route path={accountPaths.mfa} element={<MfaView onEnrollment={onEnrollment} />} />
        <Route path={authPaths.security} element={<SecurityView />} />
        <Route path={accountPaths.access} element={<AccessView />} />
        <Route path={accountPaths.system} element={<SystemView library={<ModuleLibrary />} />} />
      </Route>
      {modules.flatMap((module) =>
        module.pages.map(({ path, component: View }) => (
          <Route
            key={path}
            path={path}
            element={
              module.canAccess(can, role) ? (
                <View />
              ) : (
                <RecoveryPage
                  kind="forbidden"
                  title={t("copy.youDoNotHavePermissionToAccess")}
                  description={t("accessHelp")}
                  homeHref={authPaths.home}
                />
              )
            }
          />
        )),
      )}
      <Route path="*" element={<NotFoundView scope="protected" />} />
    </Routes>
  );
}

const Gallery = import.meta.env.DEV ? lazy(() => import("./gallery/views/GalleryView")) : null;

export function Application() {
  const protectedPath = useMatch(`${authPaths.home}/*`);
  const root = useMatch("/");
  if (
    import.meta.env.DEV &&
    Gallery &&
    protectedPath &&
    matchPath("/app/dev/ui/:section?", protectedPath.pathname)
  )
    return <Gallery />;
  if (root || protectedPath) return <Protected />;
  return (
    <AuthScene>
      <Routes>
        <Route path={authPaths.reset} element={<PasswordResetView />} />
        <Route
          path={authPaths.activate}
          element={<PasswordResetView key="activate" activation />}
        />
        <Route path={authPaths.login} element={<LoginView />} />
        <Route path="*" element={<NotFoundView scope="public" />} />
      </Routes>
    </AuthScene>
  );
}
