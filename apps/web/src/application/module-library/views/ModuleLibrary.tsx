import {
  Badge,
  Button,
  ButtonLink,
  ChoiceGroup,
  DetailList,
  Dialog,
  DialogActions,
  EmptyState,
  ErrorState,
  Inline,
  InlineNotice,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Select,
  Stack,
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
    counts,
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
  const coreVersion = catalog.data?.core_version;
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
  const headerDescription =
    section === "community"
      ? coreVersion
        ? t("installedHint", { version: coreVersion })
        : undefined
      : coreVersion
        ? counts && counts.total > 0
          ? t("installedSummary", {
              version: coreVersion,
              ready: counts.ready,
              total: counts.total,
            })
          : t("installedHint", { version: coreVersion })
        : undefined;
  const hasDialogActions = Boolean(
    current && (dependency || current.status === "failed" || openImport || current.href),
  );
  return (
    <Panel stack>
      <PanelHeader
        title={t(section === "community" ? "community" : "installed")}
        description={headerDescription}
        actions={
          section === "community" ? (
            <a
              className="nav-link ui-navigation-button"
              data-size="default"
              href="https://registry.bodhq.cz/"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("openRegistry")} <ExternalLink size={16} aria-hidden="true" />
            </a>
          ) : undefined
        }
      />
      <PanelToolbar>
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
          layout="grid"
          options={sections}
          value={section}
          onChange={changeSection}
        />
      </PanelToolbar>

      {section === "installed" && counts && counts.failed > 0 && (
        <InlineNotice
          kind="locked"
          title={t("unavailableTitle")}
          description={t("unavailableHint", { count: counts.failed })}
          actions={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              {t("reload")}
            </Button>
          }
        />
      )}

      {section === "community" && (
        <InlineNotice
          kind="info"
          title={t(revision ? "registryNoticeTitle" : "communityNoticeTitle")}
          description={revision ? t("registryHint", { revision }) : t("communityHint")}
        />
      )}

      {catalog.isPending ? (
        <LoadingState layout="list" />
      ) : catalog.isError ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : (
        <>
          {schoolModules.length > 0 && (
            <Panel as="section" surface="card" padded stack>
              <PanelHeader
                level="h3"
                title={t("schoolPackages")}
                description={t("schoolPackagesHint")}
              />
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
              {visible.map((item) => {
                const metadataItems = item.meta?.length
                  ? item.meta
                  : item.description
                    ? [item.description]
                    : [];
                return (
                  <RecordRow
                    key={item.value}
                    title={item.label}
                    badge={statusBadge(item.status)}
                    metadata={
                      metadataItems.length > 0
                        ? metadataItems.map((entry) => <ValueText key={entry}>{entry}</ValueText>)
                        : undefined
                    }
                    open={{ label: t("detail"), onClick: () => select(item.value) }}
                  />
                );
              })}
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
        </>
      )}

      {Profiles && coreVersion ? (
        <Dialog open size="wide" title={t("openImport")} onClose={closeImport}>
          <Suspense fallback={<LoadingState />}>
            <Profiles coreVersion={coreVersion} activeModules={activeModules} />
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
            <Stack>
              <Inline>{statusBadge(current.status)}</Inline>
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
                <InlineNotice
                  kind={current.status === "withdrawn" ? "locked" : "info"}
                  title={t(
                    current.status === "withdrawn" ? "withdrawnNoticeTitle" : "listedNoticeTitle",
                  )}
                  description={t(current.status === "withdrawn" ? "withdrawnHint" : "listedHint")}
                />
              )}
              <DetailList items={current.details} />
            </Stack>
            {hasDialogActions && (
              <DialogActions>
                <div className="page-actions">
                  {dependency && (
                    <Button variant="secondary" onClick={() => inspectDependency(dependency.id)}>
                      {t("inspect", { module: dependency.label })}
                    </Button>
                  )}
                  {current.status === "failed" && (
                    <Button variant="secondary" onClick={() => window.location.reload()}>
                      {t("reload")}
                    </Button>
                  )}
                  {openImport && (
                    <Button variant="secondary" onClick={openImport}>
                      {t("openImport")}
                    </Button>
                  )}
                  {current.href && (
                    <ButtonLink variant="primary" href={current.href}>
                      {t("open")}
                    </ButtonLink>
                  )}
                </div>
              </DialogActions>
            )}
          </Dialog>
        )
      )}
    </Panel>
  );
}
