import {
  AccessView,
  AppearanceView,
  LoginView,
  MfaRecoveryView,
  MfaView,
  NotificationsView,
  PasswordResetView,
  ProfileView,
  RecoveryPage,
  SchoolConfigurationProvider,
  SecurityView,
  SystemView,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, Route, Routes } from "react-router";

import { useModules } from "./catalog";
import "./i18n";
import { ModuleProvider } from "./ModuleProvider";
import { loadOverviewApis, OverviewApiProvider, overviewModuleIds } from "./overview/api";
import { OverviewLoading } from "./overview/views/OverviewLoading";
import Overview from "./overview/views/OverviewView";

function Home() {
  const { t } = useTranslation();
  const { t: app } = useTranslation("application");
  const modules = useModules();
  const available = overviewModuleIds.filter((id) => modules.some((module) => module.id === id));
  const apis = useQuery({
    queryKey: ["overview-apis", available],
    queryFn: () => loadOverviewApis(available),
    initialData: available.length ? undefined : { school: null, timetable: null, classbook: null },
    staleTime: Infinity,
  });
  if (!apis.data)
    return apis.isError ? (
      <RecoveryPage
        kind="load"
        title={app("copy.overviewUnavailable")}
        description={t("common.loadHelp")}
        onRetry={() => apis.refetch()}
      />
    ) : (
      <OverviewLoading />
    );
  return (
    <OverviewApiProvider value={apis.data}>
      <Overview />
    </OverviewApiProvider>
  );
}
function Protected() {
  // po aktivaci server ukonci relaci, na ulozeni kodu proto nechame jen tuto obrazovku
  const [codes, setCodes] = useState<string[]>();
  if (codes) return <MfaRecoveryView codes={codes} />;
  return (
    <ModuleProvider>
      <SchoolConfigurationProvider>
        <AgendaRoutes onEnrollment={setCodes} />
      </SchoolConfigurationProvider>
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
      <Route path="/app" element={<Home />} />
      <Route path="/app/notifications" element={<NotificationsView />} />
      <Route path="/app/settings" element={<Navigate to="/app/settings/profile" replace />} />
      <Route path="/app/settings/profile" element={<ProfileView />} />
      <Route path="/app/settings/appearance" element={<AppearanceView />} />
      <Route path="/app/settings/security/mfa" element={<MfaView onEnrollment={onEnrollment} />} />
      <Route path="/app/settings/security" element={<SecurityView />} />
      <Route path="/app/settings/access" element={<AccessView />} />
      <Route path="/app/settings/system" element={<SystemView />} />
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
                  homeHref="/app"
                />
              )
            }
          />
        )),
      )}
      <Route
        path="*"
        element={
          <RecoveryPage
            kind="not-found"
            title={t("pageNotFound")}
            description={t("pageNotFoundHelp")}
            homeHref="/app"
          />
        }
      />
    </Routes>
  );
}
export function Application() {
  return (
    <Routes>
      <Route path="/password-reset" element={<PasswordResetView />} />
      <Route path="/activate" element={<PasswordResetView key="activate" activation />} />
      <Route path="/login" element={<LoginView />} />
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Protected />} />
    </Routes>
  );
}
