import {
  ButtonLink,
  DisclosureSummary,
  ErrorState,
  Panel,
  PanelHeader,
  ProgressMeter,
  usePermissions,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";

import { useSchoolSetup } from "../hooks/useSchoolSetup";
import { OverviewLink, OverviewList, OverviewRow, PendingOverviewRow } from "./OverviewList";

export function SchoolSetup() {
  const { t } = useTranslation("overview");
  const can = usePermissions();
  const { resources } = useRecordCatalog();
  if (can("school.manage") && resources.some((resource) => resource.id === "school_years")) {
    return <SchoolSetupContent />;
  }
  if (!can("roles.manage") || can("school.manage")) return null;
  return (
    <Panel>
      <PanelHeader
        title={t("setup.accessTitle")}
        description={t("setup.accessDescription")}
        actions={
          <ButtonLink variant="primary" href="/app/settings/access?section=roles">
            {t("setup.accessAction")}
          </ButtonLink>
        }
      />
    </Panel>
  );
}

function SchoolSetupContent() {
  const { t } = useTranslation("overview");
  const model = useSchoolSetup();
  const next = model.steps.find((step) => !step.done);
  const completed = model.steps.filter((step) => step.done).length;
  const progress = t("setup.progress", { count: completed, total: model.steps.length });
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader
        title={t("setup.title")}
        description={model.year ? String(model.year.name) : undefined}
      />
      {model.error ? (
        <ErrorState error={model.error} onRetry={model.retry} />
      ) : model.pending ? (
        <OverviewList>
          <PendingOverviewRow />
        </OverviewList>
      ) : (
        <>
          <div className="ui-stack" data-compact>
            <p className="overview-note">{progress}</p>
            <ProgressMeter value={completed} max={model.steps.length} label={progress} />
          </div>
          {next && (
            <OverviewList>
              <OverviewRow
                title={t(`setup.${next.id}.title`)}
                detail={
                  <>
                    <p>{t(`setup.${next.id}.description`)}</p>
                    {next.id === "classes" && model.canCheckAssignments && (
                      <p>
                        {t("setup.classGaps", {
                          students: model.unassigned,
                          teachers: model.noTeacher,
                        })}
                      </p>
                    )}
                  </>
                }
                action={
                  <ButtonLink variant="primary" href={next.href}>
                    {t(`setup.${next.id}.action`)}
                  </ButtonLink>
                }
              />
            </OverviewList>
          )}
          <details>
            <DisclosureSummary>{t("setup.checklist")}</DisclosureSummary>
            <OverviewList>
              {model.steps.map((step) => (
                <OverviewLink
                  key={step.id}
                  title={t(`setup.${step.id}.title`)}
                  detail={t(step.done ? "setup.done" : "setup.remaining")}
                  label={t("setup.open")}
                  href={step.href}
                />
              ))}
            </OverviewList>
          </details>
        </>
      )}
    </Panel>
  );
}
