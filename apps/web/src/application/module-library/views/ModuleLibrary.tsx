import {
  Button,
  ChoiceGroup,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  Select,
  SettingsBrowser,
  ValueText,
} from "@bod/core";
import { Suspense } from "react";

import { RecordSummaryCheck } from "../components/RecordSummaryCheck";
import { SchoolForm } from "../components/SchoolForm";
import { useModuleLibrary } from "../hooks/useModuleLibrary";

export default function ModuleLibrary() {
  const {
    t,
    catalog,
    Profiles,
    openImport,
    closeImport,
    ownerName,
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
    schoolModules,
    revision,
    release,
  } = useModuleLibrary();
  const dependency = current?.dependency;
  if (catalog.isPending) return <LoadingState />;
  if (catalog.isError)
    return <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />;
  if (Profiles)
    return (
      <Panel stack>
        <div>
          <NavigationButton size="default" onClick={closeImport}>
            {t("backToModule", { module: ownerName })}
          </NavigationButton>
        </div>
        <Suspense fallback={<LoadingState />}>
          <Profiles coreVersion={catalog.data.core_version} activeModules={activeModules} />
        </Suspense>
      </Panel>
    );
  return (
    <Panel stack>
      <ChoiceGroup
        label={t("libraryTitle")}
        variant="filter"
        layout="wrap"
        options={sections}
        value={section}
        onChange={changeSection}
      />
      <PanelHeader
        variant="page"
        title={t(section === "community" ? "community" : "installed")}
        description={
          section === "community"
            ? revision
              ? t("registryHint", { revision })
              : t("communityHint")
            : t("installedHint", { version: catalog.data.core_version })
        }
      />
      <Input
        type="search"
        label={t("find")}
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      {schoolModules.length > 0 && (
        <Panel stack>
          <PanelHeader title={t("schoolPackages")} description={t("schoolPackagesHint")} />
          <DetailList
            items={schoolModules.map((item) => ({
              key: item.key,
              label: item.label,
              value: item.publisher
                ? t(item.official ? "officialRelease" : "verifiedRelease", {
                    version: item.value,
                    publisher: item.publisher,
                  })
                : item.value,
            }))}
          />
          {schoolModules.map(
            (item) =>
              item.summary && (
                <RecordSummaryCheck
                  key={JSON.stringify([
                    item.session,
                    item.key,
                    item.summary.approval,
                    item.access?.id,
                  ])}
                  title={item.label}
                  target={{
                    module: item.key,
                    version: item.value,
                    plan: item.summary.plan,
                    approval: item.summary.approval,
                  }}
                  scope={item.summary}
                  session={item.session}
                  access={item.access}
                />
              ),
          )}
          {schoolModules.map(
            (item) =>
              item.formPlan && (
                <SchoolForm
                  key={JSON.stringify([item.session, item.key, item.formPlan])}
                  title={item.label}
                  target={{
                    module: item.key,
                    version: item.value,
                    plan: item.formPlan,
                  }}
                />
              ),
          )}
        </Panel>
      )}
      {current ? (
        <SettingsBrowser
          label={t("choose")}
          options={visible}
          value={current.value}
          onChange={select}
        >
          {release && release.options.length > 1 && (
            <Select label={t("version")} value={release.version} onValueChange={release.select}>
              {release.options.map((item) => (
                <option key={item.version} value={item.version}>
                  {t(item.status === "withdrawn" ? "withdrawnOption" : "versionOption", {
                    version: item.version,
                    core: item.core,
                  })}
                </option>
              ))}
            </Select>
          )}
          <div>
            <ValueText
              emphasis
              tone={
                current.status === "ready"
                  ? "success"
                  : current.status === "failed" || current.status === "withdrawn"
                    ? "danger"
                    : "info"
              }
            >
              {t(current.status)}
            </ValueText>
          </div>
          {release && <p>{t(current.status === "withdrawn" ? "withdrawnHint" : "listedHint")}</p>}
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
          <div className="page-actions">
            {current.href && <NavigationLink href={current.href}>{t("open")}</NavigationLink>}
            {openImport && (
              <NavigationButton size="default" onClick={openImport}>
                {t("openImport")}
              </NavigationButton>
            )}
          </div>
        </SettingsBrowser>
      ) : schoolModules.length ? null : (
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
    </Panel>
  );
}
