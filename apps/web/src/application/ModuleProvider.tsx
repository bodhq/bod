import {
  AppShell,
  AuthProvider,
  AuthScene,
  authPaths,
  EntryPreview,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  LoadingState,
  matchesNavigationPath,
  navigationTitle,
  RecordCatalogProvider,
  RecoveryPage,
  SchoolConfigurationProvider,
  SecurityView,
  useAuthStore,
  useAuthUser,
  usePathname,
  usePermissions,
  useSearchParams,
  useTranslation,
  WorkspaceLoading,
} from "@bod/core";
import { skipToken, useQuery } from "@tanstack/react-query";
import { type ReactNode, Suspense, useMemo } from "react";
import { Navigate } from "react-router";

import { ModuleCatalog } from "./catalog";
import { useInstalledModules } from "./hooks/useInstalledModules";
import { useModuleCatalog } from "./hooks/useModuleCatalog";
import { moduleNavigation, workspaceBreadcrumbs } from "./navigation";
import { notificationPresentation } from "./notification-presentation";
import { OverviewApiProvider, overviewApis } from "./overview/api";
import { OverviewLoading } from "./overview/views/OverviewLoading";
import { PageBoundary } from "./PageBoundary";

function reloadApplication() {
  window.location.reload();
}

export function ModuleProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { t: app } = useTranslation("application");
  const pathname = usePathname();
  const entry = pathname === "/";
  const params = useSearchParams();
  const user = useAuthUser();
  const firstPassword = !!user?.must_change_password;
  const can = usePermissions();
  // prvni overeni relace vycisti cache, katalog proto nacitame az po nem
  const { plugins, isError } = useModuleCatalog(!!user && !firstPassword);
  const { loaded, definitions, error } = useInstalledModules(plugins);
  const failed = isError ? "catalog" : error;
  const modules = loaded?.modules;
  const unavailable = loaded?.failures.find((item) => matchesNavigationPath(pathname, item.href));
  const dependency = unavailable?.dependencyId;
  const emptyOverview =
    pathname === authPaths.home && !modules?.length && !!loaded?.failures.length;
  const apis = useMemo(() => loaded && overviewApis(loaded.publicApis), [loaded]);
  const catalog = useMemo(
    () => ({
      resources: definitions.flatMap((module) => module.resources),
      workflows: definitions.flatMap((module) => module.workflows),
    }),
    [definitions],
  );
  const baseModules = useMemo<FrontendModule[]>(
    () => modules ?? definitions.map((definition) => ({ ...definition, pages: [] })),
    [modules, definitions],
  );
  const role = baseModules.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const session = useAuthStore((state) => state.sessionVersion);
  const checkClasses =
    role === "teacher" && can("attendance.excuse") && !can("classbook.manage") && !firstPassword;
  const scopeQuery = apis?.classbook?.excuseScopeQuery?.(session);
  const scope = useQuery({
    ...(scopeQuery ?? { queryKey: ["navigation", "no-classbook"], queryFn: skipToken }),
    enabled: checkClasses && !!scopeQuery,
  }).data?.scope;
  const recordsQuery = apis?.school?.myRecordsQuery?.();
  const checkRecords = personal && can("profile.self.read") && !!recordsQuery && !firstPassword;
  const records = useQuery({
    ...(recordsQuery ?? { queryKey: ["navigation", "no-school"], queryFn: skipToken }),
    enabled: checkRecords,
    select: (rows) => rows.length > 0,
  });
  const hideSchool = checkRecords && !records.isError && !records.data;
  const installed = useMemo(
    () =>
      baseModules.map((module) => {
        const scoped = apis?.classbook?.withClassbookScope;
        return module.id === "classbook" && checkClasses && scoped ? scoped(module, scope) : module;
      }),
    [baseModules, apis, checkClasses, scope],
  );
  const moduleCatalog = useMemo(
    () => ({
      modules: installed,
      failures: loaded?.failures ?? [],
      hideSchool,
      hideExcuses: checkClasses && scope !== "own" && scope !== "decide",
    }),
    [installed, loaded, hideSchool, checkClasses, scope],
  );
  const { resources } = catalog;
  const accessible = useMemo(
    () =>
      installed.filter(
        (module) => !(module.id === "school" && hideSchool) && module.canAccess(can, role),
      ),
    [installed, can, role, hideSchool],
  );
  const LoadingView =
    pathname === authPaths.home && definitions.length === plugins?.modules.length
      ? OverviewLoading
      : accessible.find((module) => matchesNavigationPath(pathname, module.navigation.href))
          ?.loading;
  // pri cekani na konfiguraci i modul zachovej stejny pohled cilove stranky
  const loading = LoadingView ? (
    <LoadingState placeholder={<LoadingView />} />
  ) : (
    <WorkspaceLoading />
  );
  const navigation = useMemo(
    () => [
      ...HOME_NAVIGATION,
      ...moduleNavigation(accessible, personal, {
        teaching: t("nav.teaching"),
        organization: t("nav.organization"),
      }),
    ],
    [accessible, personal, t],
  );
  const extensions = useMemo(
    () => ({
      ...loaded?.extensions,
      "notifications.presentation": notificationPresentation(accessible),
      "access.permission-groups": Object.fromEntries(
        installed.flatMap((module) => {
          const title = navigationTitle(module.navigation) || t("nav.title");
          return [
            [module.id, title],
            ...module.resources.map((resource) => [resource.permission.split(".")[0], title]),
          ];
        }),
      ),
    }),
    [accessible, installed, loaded, t],
  );
  const content = useMemo(
    () =>
      installed.reduceRight<ReactNode>((page, module) => {
        const Provider = module.provider;
        return Provider ? <Provider key={module.id}>{page}</Provider> : page;
      }, children),
    [children, installed],
  );
  const breadcrumbs = useMemo(
    () => workspaceBreadcrumbs(pathname, params, resources, can, role, installed),
    [pathname, params, resources, can, role, installed],
  );
  return (
    <ModuleCatalog.Provider value={moduleCatalog}>
      <RecordCatalogProvider catalog={catalog}>
        <ExtensionProvider value={extensions}>
          <AuthProvider
            layout={
              firstPassword
                ? (page) => <AuthScene>{page}</AuthScene>
                : entry
                  ? (page) => <EntryPreview>{page}</EntryPreview>
                  : (page) => (
                      <AppShell
                        navigation={navigation}
                        navigationPending={!user || (!failed && !modules)}
                        breadcrumbs={breadcrumbs}
                      >
                        {page}
                      </AppShell>
                    )
            }
            onRetry={failed ? reloadApplication : undefined}
            fallback={firstPassword || entry ? <LoadingState /> : <WorkspaceLoading />}
          >
            {firstPassword ? (
              <PageBoundary route={pathname}>
                <Suspense fallback={<LoadingState layout="detail" />}>
                  <SecurityView />
                </Suspense>
              </PageBoundary>
            ) : entry ? (
              <Navigate to={authPaths.home} replace />
            ) : (
              <PageBoundary route={pathname}>
                {failed ? (
                  <RecoveryPage
                    kind="load"
                    title={t("modules.loadError")}
                    description={
                      failed === "unknown" ? t("common.loadHelp") : app(`modules.${failed}`)
                    }
                    onRetry={reloadApplication}
                  />
                ) : unavailable || emptyOverview ? (
                  <RecoveryPage
                    kind="load"
                    title={unavailable?.title ?? t("modules.loadError")}
                    description={
                      dependency
                        ? app("modules.dependency", {
                            module:
                              plugins?.modules.find((item) => item.id === dependency)?.title ??
                              dependency,
                          })
                        : app("modules.unavailable")
                    }
                    onRetry={reloadApplication}
                    homeHref={emptyOverview ? undefined : authPaths.home}
                  />
                ) : (
                  <SchoolConfigurationProvider fallback={loading}>
                    {apis ? (
                      <OverviewApiProvider value={apis}>{content}</OverviewApiProvider>
                    ) : (
                      loading
                    )}
                  </SchoolConfigurationProvider>
                )}
              </PageBoundary>
            )}
          </AuthProvider>
        </ExtensionProvider>
      </RecordCatalogProvider>
    </ModuleCatalog.Provider>
  );
}
