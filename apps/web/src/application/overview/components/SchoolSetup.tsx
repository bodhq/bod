import type { useSchoolSetup } from "../hooks/useSchoolSetup";

import {
  ButtonLink,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  ItemTitle,
  Panel,
  PanelHeader,
  ProgressMeter,
  Skeleton,
  useTranslation,
} from "@bod/core";
import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  DoorOpen,
  GraduationCap,
  Presentation,
  School,
  Users,
} from "lucide-react";

import { ClassSizes } from "./ClassSizes";
import { Metrics, PendingSchoolSummary } from "./Metrics";
import { OverviewLink, OverviewList } from "./OverviewList";

const icons = {
  year: CalendarDays,
  teachers: Presentation,
  students: GraduationCap,
  classes: School,
  subjects: BookOpen,
  groups: Users,
  rooms: DoorOpen,
  timetable: CalendarRange,
};

type Model = ReturnType<typeof useSchoolSetup>;

export function SchoolSummary({ model, sizes }: { model: Model; sizes: boolean }) {
  const { t } = useTranslation("overview");
  const items = (Object.keys(model.counts) as (keyof Model["counts"])[]).flatMap((key) => {
    const value = model.counts[key];
    return value == null ? [] : [{ key, value, label: t(`school.${key}`) }];
  });
  if (!model.steps.length || model.error) return null;
  if (model.pending) return <PendingSchoolSummary />;
  if (!model.year) return null;
  return (
    <Panel surface="card" className="overview-summary">
      <PanelHeader
        title={t("school.title")}
        description={t("school.snapshot", {
          year: String(model.year.name),
          date: dateLabel(model.snapshot),
        })}
      />
      <Metrics items={items} />
      {sizes && <ClassSizes model={model} />}
    </Panel>
  );
}

export function SchoolSetup({ model }: { model: Model }) {
  const { t } = useTranslation("overview");

  if (!model.steps.length) return null;
  if (model.error)
    return (
      <Panel surface="card" stack="compact">
        <PanelHeader title={t("setup.title")} />
        <ErrorState error={model.error} onRetry={model.retry} />
      </Panel>
    );
  if (model.pending) return <PendingSetup />;
  const remaining = model.steps.filter((step) => !step.done);
  const next = remaining[0];
  const completed = model.steps.filter((step) => step.done).length;
  const progress = t("setup.progress", { count: completed, total: model.steps.length });
  return (
    <Panel surface="card" stack="compact">
      {next && (
        <>
          <PanelHeader title={t("setup.title")} description={progress} />
          <ProgressMeter value={completed} max={model.steps.length} label={progress} />
          <ol className="overview-path">
            {remaining.slice(0, model.needsFirstYear ? 3 : 1).map((step) => {
              const Icon = icons[step.id];
              return (
                <li key={step.id} aria-current={step === next ? "step" : undefined}>
                  <Icon aria-hidden="true" />
                  <div>
                    <ItemTitle>{t(`setup.${step.id}.title`)}</ItemTitle>
                    <p>{t(`setup.${step.id}.description`)}</p>
                    {step.id === "classes" && model.canCheckAssignments && (
                      <p>
                        {t("setup.classGaps", {
                          students: model.unassigned,
                          teachers: model.noTeacher,
                        })}
                      </p>
                    )}
                    {step === next && (
                      <ButtonLink variant="primary" href={step.href}>
                        {t(`setup.${step.id}.action`)}
                      </ButtonLink>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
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

export function PendingSetup() {
  const { t } = useTranslation("overview");
  return (
    <Panel surface="card" stack="compact" aria-busy="true">
      <PanelHeader title={t("setup.title")} description={<Skeleton variant="value" />} />
      <Skeleton />
      <Skeleton variant="title" />
      <Skeleton />
      <Skeleton variant="control" />
    </Panel>
  );
}
