import {
  Badge,
  Button,
  ChoiceGroup,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Select,
  ValueText,
} from "@bod/core";
import { ExternalLink } from "lucide-react";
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
  const statusBadge = (status: (typeof visible)[number]["status"]) => (
    <Badge
      kind="status"
      tone={
        status === "ready"
          ? "success"
          : status === "failed" || status === "withdrawn"
            ? "danger"
            : "info"
      }
    >
      {t(status)}
    </Badge>
  );
  return (
    <Panel stack="compact">
      <PanelHeader
        title={t(section === "community" ? "community" : "installed")}
        description={
          section === "community"
            ? revision
              ? t("registryHint", { revision })
              : t("communityHint")
            : t("installedHint", { version: catalog.data.core_version })
        }
      />
      <PanelToolbar
        actions={
          section === "community" && (
            <a href="https://registry.bodhq.cz/" target="_blank" rel="noopener noreferrer">
              {t("openRegistry")} <ExternalLink aria-hidden="true" />
            </a>
          )
        }
      >
        <Input
          type="search"
          fieldWidth="standard"
          aria-label={t("find")}
          placeholder={t("find")}
          value={query}
          onChange={(event) => search(event.target.value)}
        />
        <ChoiceGroup
          label={t("libraryTitle")}
          variant="filter"
          layout="scroll"
          options={sections}
          value={section}
          onChange={changeSection}
        />
      </PanelToolbar>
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
      {visible.length > 0 ? (
        <ul className="ui-plain-list" aria-label={t("choose")}>
          {visible.map((item) => (
            <RecordRow
              key={item.value}
              title={item.label}
              badge={statusBadge(item.status)}
              metadata={item.description && <ValueText>{item.description}</ValueText>}
              open={{ label: t("detail"), onClick: () => select(item.value) }}
            />
          ))}
        </ul>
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

      {Profiles ? (
        <Dialog open size="wide" title={t("openImport")} onClose={closeImport}>
          <Suspense fallback={<LoadingState />}>
            <Profiles coreVersion={catalog.data.core_version} activeModules={activeModules} />
          </Suspense>
        </Dialog>
      ) : (
        current && (
          <Dialog
            open
            title={current.label}
            description={current.description}
            onClose={() => select("")}
            contentKey={current.value}
          >
            <Panel stack>
              <div>{statusBadge(current.status)}</div>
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
              {release && (
                <p>{t(current.status === "withdrawn" ? "withdrawnHint" : "listedHint")}</p>
              )}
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
              {(current.href || openImport) && (
                <div className="page-actions">
                  {current.href && <NavigationLink href={current.href}>{t("open")}</NavigationLink>}
                  {openImport && (
                    <NavigationButton size="default" onClick={openImport}>
                      {t("openImport")}
                    </NavigationButton>
                  )}
                </div>
              )}
            </Panel>
          </Dialog>
        )
      )}
    </Panel>
  );
}
