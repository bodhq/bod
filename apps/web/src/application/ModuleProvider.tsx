import {
  AppShell,
  AuthProvider,
  authPaths,
  EntryPreview,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  LoadingState,
  matchesNavigationPath,
  navigationTitle,
  pluginCatalogQuery,
  RecordCatalogProvider,
  RecoveryPage,
  SchoolConfigurationProvider,
  useAuthUser,
  usePathname,
  usePermissions,
  useSearchParams,
  useTranslation,
  WorkspaceLoading,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";
import { Navigate } from "react-router";

import { ModuleCatalog } from "./catalog";
import { useInstalledModules } from "./hooks/useInstalledModules";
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
  const can = usePermissions();
  // prvni overeni relace vycisti cache, katalog proto nacitame az po nem
  const { data: plugins, isError } = useQuery({ ...pluginCatalogQuery, enabled: !!user });
  const { loaded, definitions, error } = useInstalledModules(user ? plugins : undefined);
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
  const installed = useMemo<FrontendModule[]>(
    () => modules ?? definitions.map((definition) => ({ ...definition, pages: [] })),
    [modules, definitions],
  );
  const moduleCatalog = useMemo(
    () => ({ modules: installed, failures: loaded?.failures ?? [] }),
    [installed, loaded],
  );
  const role = installed.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const { resources } = catalog;
  const accessible = useMemo(
    () => installed.filter((module) => module.canAccess(can, role)),
    [installed, can, role],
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
      "notifications.presentation": notificationPresentation(
        new Set(accessible.map((module) => module.id)),
      ),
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
              entry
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
            fallback={entry ? <LoadingState /> : <WorkspaceLoading />}
          >
            {entry ? (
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
