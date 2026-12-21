import {
  Badge,
  Button,
  ChoiceGroup,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationLink,
  Panel,
  PanelHeader,
  SettingsBrowser,
} from "@bod/core";
import { Suspense } from "react";

import { useModuleLibrary } from "../hooks/useModuleLibrary";

export default function ModuleLibrary() {
  const {
    t,
    catalog,
    Profiles,
    activeModules,
    sections,
    section,
    changeSection,
    query,
    search,
    visible,
    select,
    inspectDependency,
    current,
  } = useModuleLibrary();
  const dependency = current?.dependency;
  if (catalog.isPending) return <LoadingState />;
  if (catalog.isError)
    return <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />;
  return (
    <Panel className="ui-stack">
      <ChoiceGroup
        label={t("libraryTitle")}
        variant="filter"
        layout="wrap"
        options={sections}
        value={section}
        onChange={changeSection}
      />
      {section === "profiles" && Profiles ? (
        <Suspense fallback={<LoadingState />}>
          <Profiles coreVersion={catalog.data.core_version} activeModules={activeModules} />
        </Suspense>
      ) : (
        <>
          <PanelHeader
            title={t(section === "community" ? "community" : "installed")}
            description={
              section === "community"
                ? t("communityHint")
                : t("installedHint", { version: catalog.data.core_version })
            }
          />
          <Input
            type="search"
            label={t("find")}
            value={query}
            onChange={(event) => search(event.target.value)}
          />
          {current ? (
            <SettingsBrowser
              label={t("choose")}
              options={visible}
              value={current.value}
              onChange={select}
            >
              <div>
                <Badge
                  kind="status"
                  tone={
                    current.status === "ready"
                      ? "success"
                      : current.status === "failed"
                        ? "danger"
                        : "info"
                  }
                >
                  {t(current.status)}
                </Badge>
              </div>
              <DetailList items={current.details} />
              {dependency && (
                <div>
                  <Button variant="secondary" onClick={() => inspectDependency(dependency.id)}>
                    {t("inspect", { module: dependency.label })}
                  </Button>
                </div>
              )}
              {current.status === "failed" && (
                <div>
                  <Button variant="secondary" onClick={() => window.location.reload()}>
                    {t("reload")}
                  </Button>
                </div>
              )}
              {current.href && (
                <div>
                  <NavigationLink href={current.href}>{t("open")}</NavigationLink>
                </div>
              )}
            </SettingsBrowser>
          ) : (
            <EmptyState
              title={t("empty")}
              description={query ? t("noMatch") : undefined}
              action={
                query && (
                  <Button variant="secondary" onClick={() => search("")}>
                    {t("clear")}
                  </Button>
                )
              }
            />
          )}
        </>
      )}
    </Panel>
  );
}
