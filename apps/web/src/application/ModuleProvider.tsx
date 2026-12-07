import {
  AppShell,
  ErrorState,
  ExtensionProvider,
  type FrontendModule,
  HOME_NAVIGATION,
  LoadingState,
  navigationTitle,
  RecordCatalogProvider,
  useAuthUser,
  usePathname,
  usePermissions,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { ModuleCatalog } from "./catalog";
import { loadModules } from "./installed-modules";
import { workspaceBreadcrumbs } from "./navigation";

export function ModuleProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [modules, setModules] = useState<FrontendModule[] | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [attempt, retry] = useState(0);
  const catalog = useMemo(
    () => ({
      resources: modules?.flatMap((module) => module.resources) ?? [],
      workflows: modules?.flatMap((module) => module.workflows) ?? [],
    }),
    [modules],
  );
  const pathname = usePathname();
  const params = useSearchParams();
  const user = useAuthUser();
  const can = usePermissions();
  // biome-ignore lint/correctness/useExhaustiveDependencies: The retry counter deliberately restarts this request.
  useEffect(() => {
    let active = true;
    void loadModules()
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
  if (failed)
    return (
      <ErrorState
        title={t("modules.loadError")}
        error={failed}
        onRetry={() => {
          setFailed(null);
          retry((value) => value + 1);
        }}
      />
    );
  if (!modules) return <LoadingState />;
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const { resources } = catalog;
  const navigation = [
    ...HOME_NAVIGATION,
    ...modules
      .filter((module) => module.canAccess(can, role))
      .map((module) => ({
        ...module.navigation,
        title: navigationTitle(module.navigation, personal),
        personalTitle: undefined,
        titleKey: undefined,
        personalTitleKey: undefined,
      })),
  ];
  const extensions = Object.assign({}, ...modules.map((module) => module.extensions ?? {}));
  extensions["access.role-contexts"] = modules.flatMap(
    (module) =>
      (module.extensions?.["access.role-contexts"] ?? []) as { value: string; label: string }[],
  );
  extensions["access.default-roles"] = modules.flatMap(
    (module) => (module.extensions?.["access.default-roles"] ?? []) as string[],
  );
  extensions["access.role-labels"] = Object.assign(
    {},
    ...modules.map((module) => module.extensions?.["access.role-labels"] ?? {}),
  );
  let content = children;
  for (const module of [...modules].reverse()) {
    const Provider = module.provider;
    if (Provider) content = <Provider>{content}</Provider>;
  }
  return (
    <ModuleCatalog.Provider value={modules}>
      <RecordCatalogProvider catalog={catalog}>
        <ExtensionProvider value={extensions}>
          <AppShell
            navigation={navigation}
            breadcrumbs={workspaceBreadcrumbs(pathname, params, resources, can, role, modules)}
          >
            {content}
          </AppShell>
        </ExtensionProvider>
      </RecordCatalogProvider>
    </ModuleCatalog.Provider>
  );
}
