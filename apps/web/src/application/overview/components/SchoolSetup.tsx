import {
  Badge,
  BadgeGroup,
  ButtonLink,
  DisclosureSummary,
  ErrorState,
  Panel,
  PanelHeader,
  RecordRow,
  Skeleton,
  usePermissions,
  useRecordCatalog,
  useTranslation,
  ValueText,
} from "@bod/core";

import { useSchoolSetup } from "../hooks/useSchoolSetup";

export function SchoolSetup() {
  const can = usePermissions();
  const { resources } = useRecordCatalog();
  if (!resources.some((resource) => resource.id === "school_years")) return null;
  if (can("school.manage")) return <SchoolSetupContent />;
  return can("roles.manage") ? <SchoolAccessSetup /> : null;
}

function SchoolAccessSetup() {
  const { t } = useTranslation("overview");
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("setup.accessTitle")}
        description={t("setup.accessDescription")}
        actions={
          <ButtonLink variant="primary" href="/app/settings/access?section=roles">
            {t("setup.accessAction")}
          </ButtonLink>
        }
      />
      <p>{t("setup.accessHint")}</p>
    </Panel>
  );
}

function SchoolSetupContent() {
  const { t } = useTranslation("overview");
  const model = useSchoolSetup();
  const next = model.steps.find((step) => !step.done);
  const complete = model.steps.filter((step) => step.done).length;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("setup.title")}
        description={t("setup.description")}
        actions={
          !model.pending &&
          !model.error &&
          next && (
            <ButtonLink variant="primary" href={next.href}>
              {t(`setup.${next.id}.action`)}
            </ButtonLink>
          )
        }
      />
      {model.error ? (
        <ErrorState error={model.error} onRetry={model.retry} />
      ) : (
        <>
          <BadgeGroup>
            {model.pending ? (
              <Skeleton variant="badge" />
            ) : (
              <>
                <ValueText>
                  {t("setup.progress", { count: complete, total: model.steps.length })}
                </ValueText>
                {model.year && <Badge kind="group">{String(model.year.name)}</Badge>}
              </>
            )}
          </BadgeGroup>
          <ul className="ui-plain-list">
            {(model.pending
              ? model.steps.slice(0, 3)
              : model.steps.filter((step) => !step.done)
            ).map((step) => (
              <RecordRow
                key={step.id}
                pending={model.pending}
                title={model.pending ? undefined : t(`setup.${step.id}.title`)}
                metadata={
                  model.pending ? undefined : (
                    <Badge kind="status" tone={step.id === next?.id ? "warning" : "neutral"}>
                      {t(step.id === next?.id ? "setup.next" : "setup.remaining")}
                    </Badge>
                  )
                }
                actions={
                  !model.pending &&
                  step.id !== next?.id && (
                    <ButtonLink variant="secondary" href={step.href}>
                      {t("setup.open")}
                    </ButtonLink>
                  )
                }
              >
                {!model.pending && step.id === next?.id && (
                  <p>
                    {t(`setup.${step.id}.description`)}
                    {step.id === "classes" &&
                      !!model.year &&
                      ` ${t("setup.classGaps", { students: model.unassigned, teachers: model.noTeacher })}`}
                  </p>
                )}
              </RecordRow>
            ))}
          </ul>
          {!model.pending && (
            <details>
              <DisclosureSummary>{t("setup.completed")}</DisclosureSummary>
              <ul className="ui-plain-list">
                {model.steps
                  .filter((step) => step.done)
                  .map((step) => (
                    <RecordRow
                      key={step.id}
                      title={t(`setup.${step.id}.title`)}
                      metadata={
                        <ValueText>
                          {step.count != null ? String(step.count) : t("setup.published")}
                        </ValueText>
                      }
                      actions={
                        <ButtonLink variant="secondary" href={step.href}>
                          {t("setup.open")}
                        </ButtonLink>
                      }
                    />
                  ))}
              </ul>
            </details>
          )}
          <p className="text-sm text-(--color-muted-foreground)">{t("setup.scopeHint")}</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink variant="secondary" href="/app/school?evidence=parent_students">
              {t("setup.families")}
            </ButtonLink>
            <ButtonLink variant="secondary" href="/app/school?evidence=teaching_groups">
              {t("setup.groups")}
            </ButtonLink>
          </div>
        </>
      )}
    </Panel>
  );
}
