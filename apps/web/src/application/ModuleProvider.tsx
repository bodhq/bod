import {
  AppShell,
  AuthProvider,
  ErrorState,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  type ModuleDefinition,
  navigationTitle,
  RecordCatalogProvider,
  useAuthUser,
  usePathname,
  usePermissions,
  useSearchParams,
  useTranslation,
  WorkspaceLoading,
} from "@bod/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { ModuleCatalog } from "./catalog";
import { loadModules } from "./installed-modules";
import { workspaceBreadcrumbs } from "./navigation";
import { notificationPresentation } from "./notification-presentation";
import { PageBoundary } from "./PageBoundary";

export function ModuleProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [modules, setModules] = useState<FrontendModule[] | null>(null);
  const [definitions, setDefinitions] = useState<ModuleDefinition[]>([]);
  const [failed, setFailed] = useState<unknown>(null);
  const [attempt, retry] = useState(0);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: The retry counter deliberately restarts this request.
  useEffect(() => {
    let active = true;
    void loadModules((value) => {
      if (active) setDefinitions(value);
    })
      .then((value) => {
        if (active) setModules(value);
      })
      .catch((error: unknown) => {
        if (active) setFailed(error);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const installed: FrontendModule[] =
    modules ?? definitions.map((definition) => ({ ...definition, pages: [] }));
  const role = installed.map((module) => module.audience?.(user)).find(Boolean);
  const LoadingView =
    installed.find(
      (module) =>
        module.canAccess(can, role) &&
        (pathname === module.navigation.href || pathname.startsWith(`${module.navigation.href}/`)),
    )?.loading ?? WorkspaceLoading;
  const personal = role === "student" || role === "parent";
  const { resources } = catalog;
  const navigation = [
    ...HOME_NAVIGATION,
    ...installed
      .filter((module) => module.canAccess(can, role))
      .map((module) => ({
        ...module.navigation,
        title: navigationTitle(module.navigation, personal),
        personalTitle: undefined,
        titleKey: undefined,
        personalTitleKey: undefined,
      })),
  ];
  const extensions = Object.assign({}, ...installed.map((module) => module.extensions ?? {}));
  extensions["notifications.presentation"] = notificationPresentation(
    new Set(installed.filter((module) => module.canAccess(can, role)).map((module) => module.id)),
  );
  extensions["access.permission-groups"] = Object.fromEntries(
    installed.flatMap((module) => {
      const title = navigationTitle(module.navigation);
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
  extensions["access.role-labels"] = Object.assign(
    {},
    ...installed.map((module) => module.extensions?.["access.role-labels"] ?? {}),
  );
  let content = children;
  for (const module of [...installed].reverse()) {
    const Provider = module.provider;
    if (Provider) content = <Provider>{content}</Provider>;
  }
  return (
    <ModuleCatalog.Provider value={installed}>
      <RecordCatalogProvider catalog={catalog}>
        <ExtensionProvider value={extensions}>
          <AppShell
            navigation={navigation}
            navigationPending={!failed && (!installed.length || !user)}
            breadcrumbs={workspaceBreadcrumbs(pathname, params, resources, can, role, installed)}
          >
            <AuthProvider
              fallback={
                <>
                  <span className="sr-only" role="status">
                    {t("common.loading")}
                  </span>
                  <WorkspaceLoading />
                </>
              }
            >
              <PageBoundary key={pathname}>
                {failed ? (
                  <ErrorState
                    title={t("modules.loadError")}
                    error={failed}
                    onRetry={() => {
                      setFailed(null);
                      retry((value) => value + 1);
                    }}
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
          </AppShell>
        </ExtensionProvider>
      </RecordCatalogProvider>
    </ModuleCatalog.Provider>
  );
}
