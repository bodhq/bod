import {
  AccessView,
  AppearanceView,
  EmptyState,
  ErrorState,
  LoginView,
  MfaView,
  ModuleLayout,
  i18n as moduleI18n,
  NotificationsView,
  PasswordResetView,
  ProfileView,
  SecurityView,
  useAuthUser,
  useTranslation as useModuleTranslation,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router";

import { useModules } from "./catalog";
import "./i18n";
import ModuleOverview from "./ModuleOverview";
import { ModuleProvider } from "./ModuleProvider";
import { loadOverviewApis, OverviewApiProvider } from "./overview/api";
import { OverviewLoading } from "./overview/views/OverviewLoading";
import Overview from "./overview/views/OverviewView";

function Home() {
  const { t } = useTranslation();
  const modules = useModules();
  const available = ["school", "rooms", "timetable", "classbook"].every((id) =>
    modules.some((module) => module.id === id),
  );
  const apis = useQuery({
    queryKey: ["overview-apis"],
    queryFn: loadOverviewApis,
    enabled: available,
    staleTime: Infinity,
  });
  if (!available) return <ModuleOverview />;
  if (!apis.data)
    return apis.isError ? (
      <ModuleLayout title={t("nav.overview")}>
        <ErrorState error={apis.error} onRetry={() => apis.refetch()} />
      </ModuleLayout>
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
  return (
    <ModuleProvider>
      <AgendaRoutes />
    </ModuleProvider>
  );
}
function AgendaRoutes() {
  useModuleTranslation("application");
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
      <Route path="/app/settings/security/mfa" element={<MfaView />} />
      <Route path="/app/settings/security" element={<SecurityView />} />
      <Route path="/app/settings/access" element={<AccessView />} />
      {modules.flatMap((module) =>
        module.pages.map(({ path, component: View }) => (
          <Route
            key={path}
            path={path}
            element={
              module.canAccess(can, role) ? (
                <View />
              ) : (
                <ModuleLayout title={module.navigation.title}>
                  <EmptyState
                    title={moduleI18n.t("application:copy.youDoNotHavePermissionToAccess")}
                  />
                </ModuleLayout>
              )
            }
          />
        )),
      )}
      <Route
        path="*"
        element={
          <ModuleLayout title={moduleI18n.t("application:copy.pageUnavailable")}>
            <EmptyState title={moduleI18n.t("application:copy.thisPageDoesNotExistOrIts")} />
          </ModuleLayout>
        }
      />
    </Routes>
  );
}
export function Application() {
  return (
    <Routes>
      <Route path="/password-reset" element={<PasswordResetView />} />
      <Route path="/login" element={<LoginView />} />
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Protected />} />
    </Routes>
  );
}
