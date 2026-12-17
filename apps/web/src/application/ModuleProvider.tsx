import {
  AppShell,
  AuthProvider,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  type ModuleDefinition,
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
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { ModuleCatalog } from "./catalog";
import { loadModules, ModuleLoadError } from "./installed-modules";
import { moduleNavigation, workspaceBreadcrumbs } from "./navigation";
import { notificationPresentation } from "./notification-presentation";
import { PageBoundary } from "./PageBoundary";

function reloadApplication() {
  window.location.reload();
}

export function ModuleProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { t: app } = useTranslation("application");
  const [modules, setModules] = useState<FrontendModule[] | null>(null);
  const [definitions, setDefinitions] = useState<ModuleDefinition[]>([]);
  const [loadError, setLoadError] = useState<ModuleLoadError["reason"] | "unknown" | null>(null);
  const catalog = useMemo(
    () => ({
      resources: (modules ?? definitions).flatMap((module) => module.resources),
      workflows: (modules ?? definitions).flatMap((module) => module.workflows),
    }),
    [modules, definitions],
  );
  const pathname = usePathname();
  const params = useSearchParams();
  const user = useAuthUser();
  const can = usePermissions();
  // prvni overeni relace vycisti cache, katalog proto nacitame az po nem
  const { data: plugins, isError } = useQuery({ ...pluginCatalogQuery, enabled: !!user });
  const failed = isError ? "catalog" : loadError;
  useEffect(() => {
    if (!plugins) return;
    let active = true;
    void loadModules(plugins, (value) => {
      const href = value.at(-1)?.navigation.href;
      const path = window.location.pathname;
      if (active && href && (path === href || path.startsWith(`${href}/`))) setDefinitions(value);
    })
      .then((value) => {
        if (active) setModules(value);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof ModuleLoadError ? error.reason : "unknown");
      });
    return () => {
      active = false;
    };
  }, [plugins]);
  const installed = useMemo<FrontendModule[]>(
    () => modules ?? definitions.map((definition) => ({ ...definition, pages: [] })),
    [modules, definitions],
  );
  const role = installed.map((module) => module.audience?.(user)).find(Boolean);
  const LoadingView =
    installed.find(
      (module) =>
        module.canAccess(can, role) &&
        (pathname === module.navigation.href || pathname.startsWith(`${module.navigation.href}/`)),
    )?.loading ?? WorkspaceLoading;
  const personal = role === "student" || role === "parent";
  const { resources } = catalog;
  const accessible = useMemo(
    () => installed.filter((module) => module.canAccess(can, role)),
    [installed, can, role],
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
            fallback={
              <>
                <span className="sr-only" role="status">
                  {t("common.loading")}
                </span>
                <WorkspaceLoading />
              </>
            }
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
              ) : !modules ? (
                <>
                  <span className="sr-only" role="status">
                    {t("common.loading")}
                  </span>
                  <div aria-busy="true">
                    <div aria-hidden="true" inert>
                      <LoadingView />
                    </div>
                  </div>
                </>
              ) : (
                content
              )}
            </PageBoundary>
          </AuthProvider>
        </ExtensionProvider>
      </RecordCatalogProvider>
    </ModuleCatalog.Provider>
  );
}
