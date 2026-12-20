import {
  AppShell,
  AuthProvider,
  authPaths,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  LoadingState,
  matchesNavigationPath,
  navigationTitle,
  pluginCatalogQuery,
  RecordCatalogProvider,
  RecoveryPage,
  useAuthUser,
  usePathname,
  usePermissions,
  useSearchParams,
  useTranslation,
  WorkspaceLoading,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";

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
  const params = useSearchParams();
  const user = useAuthUser();
  const can = usePermissions();
  // prvni overeni relace vycisti cache, katalog proto nacitame az po nem
  const { data: plugins, isError } = useQuery({ ...pluginCatalogQuery, enabled: !!user });
  const { loaded, definitions, error } = useInstalledModules(user ? plugins : undefined);
  const failed = isError ? "catalog" : error;
  const modules = loaded?.modules;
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
  const role = installed.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const { resources } = catalog;
  const accessible = useMemo(
    () => installed.filter((module) => module.canAccess(can, role)),
    [installed, can, role],
  );
  const LoadingView =
    (pathname === authPaths.home && definitions.length === plugins?.modules.length
      ? OverviewLoading
      : accessible.find((module) => matchesNavigationPath(pathname, module.navigation.href))
          ?.loading) ?? WorkspaceLoading;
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
  const extensions = useMemo(() => {
    const extensions: Record<string, unknown> = Object.assign(
      {},
      ...installed.map((module) => module.extensions ?? {}),
    );
    extensions["notifications.presentation"] = notificationPresentation(
      new Set(accessible.map((module) => module.id)),
    );
    extensions["access.permission-groups"] = Object.fromEntries(
      installed.flatMap((module) => {
        const title = navigationTitle(module.navigation) || t("nav.title");
        return [
          [module.id, title],
          ...module.resources.map((resource) => [resource.permission.split(".")[0], title]),
        ];
      }),
    );
    extensions["access.role-contexts"] = installed.flatMap(
      (module) =>
        (module.extensions?.["access.role-contexts"] ?? []) as { value: string; label: string }[],
    );
    extensions["access.default-roles"] = installed.flatMap(
      (module) => (module.extensions?.["access.default-roles"] ?? []) as string[],
    );
    for (const key of ["access.role-labels", "access.audit-titles"]) {
      extensions[key] = Object.assign(
        {},
        ...installed.map((module) => module.extensions?.[key] ?? {}),
      );
    }
    return extensions;
  }, [accessible, installed, t]);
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
    <ModuleCatalog.Provider value={installed}>
      <RecordCatalogProvider catalog={catalog}>
        <ExtensionProvider value={extensions}>
          <AuthProvider
            layout={(page) => (
              <AppShell
                navigation={navigation}
                navigationPending={!user || (!failed && !modules)}
                breadcrumbs={breadcrumbs}
              >
                {page}
              </AppShell>
            )}
            onRetry={failed ? reloadApplication : undefined}
            fallback={<LoadingState placeholder={<WorkspaceLoading />} />}
          >
            <PageBoundary route={pathname}>
              {failed ? (
                <RecoveryPage
                  kind="load"
                  title={t("modules.loadError")}
                  description={
                    failed === "unknown"
                      ? t("common.loadHelp")
                      : typeof failed === "string"
                        ? app(`modules.${failed}`)
                        : app("modules.invalid", { module: failed.invalidModule })
                  }
                  onRetry={reloadApplication}
                />
              ) : !apis ? (
                <LoadingState placeholder={<LoadingView />} />
              ) : (
                <OverviewApiProvider value={apis}>{content}</OverviewApiProvider>
              )}
            </PageBoundary>
          </AuthProvider>
        </ExtensionProvider>
      </RecordCatalogProvider>
    </ModuleCatalog.Provider>
  );
}
