import {
  AccessView,
  AppearanceView,
  AuthProvider,
  EmptyState,
  LoadingState,
  LoginView,
  ModuleLayout,
  ProfileView,
  SecurityView,
  useAuthUser,
  usePermissions,
} from "@bod/core";
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";

import { useModules } from "./catalog";
import ModuleOverview from "./ModuleOverview";
import { ModuleProvider } from "./ModuleProvider";

const Overview = lazy(() => import("./overview/views/OverviewView"));
function Home() {
  const modules = useModules();
  return ["school", "rooms", "timetable", "classbook"].every((id) =>
    modules.some((module) => module.id === id),
  ) ? (
    <Suspense fallback={<LoadingState />}>
      <Overview />
    </Suspense>
  ) : (
    <ModuleOverview />
  );
}
function Protected() {
  return (
    <AuthProvider>
      <ModuleProvider>
        <AgendaRoutes />
      </ModuleProvider>
    </AuthProvider>
  );
}
function AgendaRoutes() {
  const modules = useModules();
  const can = usePermissions();
  const user = useAuthUser();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  return (
    <Routes>
      <Route path="/app" element={<Home />} />
      <Route path="/app/settings" element={<Navigate to="/app/settings/profile" replace />} />
      <Route path="/app/settings/profile" element={<ProfileView />} />
      <Route path="/app/settings/appearance" element={<AppearanceView />} />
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
                  <EmptyState title="K této agendě nemáte oprávnění" />
                </ModuleLayout>
              )
            }
          />
        )),
      )}
      <Route
        path="*"
        element={
          <ModuleLayout title="Stránka není dostupná">
            <EmptyState title="Tato stránka neexistuje nebo agenda není nainstalovaná." />
          </ModuleLayout>
        }
      />
    </Routes>
  );
}
export function Application() {
  return (
    <Routes>
      <Route path="/login" element={<LoginView />} />
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Protected />} />
    </Routes>
  );
}
