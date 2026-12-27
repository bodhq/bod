import type { useSchoolSetup } from "../hooks/useSchoolSetup";

import {
  accountPaths,
  ButtonLink,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  Panel,
  PanelHeader,
  ProgressMeter,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { Metrics, PendingSchoolSummary } from "./Metrics";
import { OverviewLink, OverviewList, OverviewRow } from "./OverviewList";

type Model = ReturnType<typeof useSchoolSetup>;

export function SchoolSummary({ model }: { model: Model }) {
  const { t } = useTranslation("overview");
  const items = (Object.keys(model.counts) as (keyof Model["counts"])[]).flatMap((key) => {
    const value = model.counts[key];
    return value == null ? [] : [{ key, value, label: t(`school.${key}`) }];
  });
  if (!model.steps.length || (!model.pending && !model.error && !model.year)) return null;
  if (model.pending && !model.error) return <PendingSchoolSummary />;
  return (
    <Panel className="overview-summary">
      <PanelHeader
        title={t("school.title")}
        description={
          model.year && !model.error
            ? `${model.year.name}, ${dateLabel(model.snapshot)}`
            : undefined
        }
      />
      {model.error ? (
        <ErrorState error={model.error} onRetry={model.retry} />
      ) : (
        <Metrics items={items} />
      )}
    </Panel>
  );
}

export function SchoolSetup({ model }: { model: Model }) {
  const { t } = useTranslation("overview");
  const can = usePermissions();
  if (model.steps.length)
    return model.error || model.pending ? null : <SchoolSetupContent model={model} />;
  if (!can("roles.manage") || can("school.manage")) return null;
  return (
    <Panel>
      <PanelHeader
        title={t("setup.accessTitle")}
        description={t("setup.accessDescription")}
        actions={
          <ButtonLink variant="primary" href={`${accountPaths.access}?section=roles`}>
            {t("setup.accessAction")}
          </ButtonLink>
        }
      />
    </Panel>
  );
}

function SchoolSetupContent({ model }: { model: Model }) {
  const { t } = useTranslation("overview");
  const next = model.steps.find((step) => !step.done);
  const completed = model.steps.filter((step) => step.done).length;
  const progress = t("setup.progress", { count: completed, total: model.steps.length });
  return (
    <Panel stack="compact">
      {next && (
        <>
          <PanelHeader title={t("setup.title")} />
          <div className="ui-stack" data-compact>
            <p className="overview-note">{progress}</p>
            <ProgressMeter value={completed} max={model.steps.length} label={progress} />
          </div>
        </>
      )}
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
        <DisclosureSummary>{next ? t("setup.checklist") : t("setup.completed")}</DisclosureSummary>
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
    </Panel>
  );
}
