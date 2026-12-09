import type { ReactNode } from "react";

import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  NavigationButton,
  Panel,
  PanelToolbar,
  Popover,
  RecordDialog,
  ReferenceScopeProvider,
  RelatedRecords,
  ResourceManager,
  rowLabel,
  Select,
  StepProgress,
  SubNavigation,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";
import { PlanningGroups } from "@bod/school";
import {
  CalendarDays,
  ChartNoAxesCombined,
  GitCompareArrows,
  History,
  List,
  Settings2,
  WandSparkles,
} from "lucide-react";

import "../../planning/editor/styles.css";
import { TimetableEditor } from "../../planning/editor/views/TimetableEditor";
import { PlanningPreferences } from "../../planning/preferences/views/PlanningPreferences";
import { TimetableVersionDialog } from "../../planning/versions/components/TimetableVersionDialog";
import { BellSchedule } from "../../preparation/bells/views/BellSchedule";
import { CommonTeachingBlocks } from "../../preparation/blocks/views/CommonTeachingBlocks";
import { AcademicCalendar } from "../../preparation/calendar/views/AcademicCalendar";
import { CycleDesigner } from "../../preparation/cycles/views/CycleDesigner";
import { TeachingLoads } from "../../preparation/teaching-loads/views/TeachingLoads";
import { PlannerPreparation, StartTimetable } from "../../preparation/views/PlannerPreparation";
import { phases, plannerPhase, steps } from "../planner-navigation";
import { usePlannerWorkspace } from "../usePlannerWorkspace";

export function PlannerWorkspace({
  yearSelector,
  onDirtyChange,
}: {
  yearSelector?: ReactNode;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const [workspace] = useQueryValue("workspace", "manual");
  const [canvasFocus] = useQueryValue("canvasFocus");
  const {
    getResource,
    hasSchoolYear,
    stepHref,
    step,
    setStep,
    setCycleDirty,
    navigate,
    creatingPlan,
    setCreatingPlan,
    planFields,
    planInitial,
    createPlan,
    creatingVersion,
    setCreatingVersion,
    createVersion,
    setPlanId,
    setVersionId,
    plans,
    versions,
    availablePlans,
    plan,
    activePlanId,
    availableVersions,
    version,
    needsPlan,
    section,
    resourceId,
    resource,
    bound,
  } = usePlannerWorkspace({ onDirtyChange });
  const go = (value: string, assignmentId?: string) => {
    if (value !== step || assignmentId)
      navigate(() =>
        setStep(value, {
          plan: activePlanId,
          version: String(version?.id ?? ""),
          tab: "",
          loadAssignment: assignmentId ?? "",
        }),
      );
  };
  const phase = phases[plannerPhase(step)] ?? phases[0];
  const contextSelectors = (
    <>
      {yearSelector}
      {availablePlans.length > 1 ? (
        <Select
          searchable
          label={t("planner.plan")}
          fieldWidth="short"
          value={activePlanId}
          onValueChange={(value) => navigate(() => setPlanId(value, { version: "", tab: "" }))}
        >
          {availablePlans.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {rowLabel(row)}
              {row.frozen_at ? `, ${t("planner.locked")}` : ""}
            </option>
          ))}
        </Select>
      ) : plan ? (
        <BadgeGroup>
          <ValueText>{rowLabel(plan)}</ValueText>
          {!!plan.frozen_at && <Badge kind="locked">{t("planner.locked")}</Badge>}
        </BadgeGroup>
      ) : null}
    </>
  );
  const assemblyNavigation = [
    { id: "manual", title: t("assembly.manual"), icon: CalendarDays },
    { id: "generate", title: t("generator.open"), icon: WandSparkles },
    { id: "history", title: t("commands.history"), icon: History },
    { id: "compare", title: t("compare.open"), icon: GitCompareArrows },
    { id: "analysis", title: t("analysis.open"), icon: ChartNoAxesCombined },
  ];
  const assemblyHref = (id: string) => {
    const [path, search] = stepHref("versions").split("?");
    const query = new URLSearchParams(search);
    query.set("workspace", id);
    return `${path}?${query}`;
  };
  const isDraftArea = ["versions", "preferences", "review"].includes(step);
  const versionControls = version ? (
    availableVersions.length > 1 ? (
      <Select
        searchable
        label={t("planner.draft")}
        fieldWidth="standard"
        value={String(version?.id ?? "")}
        onValueChange={setVersionId}
      >
        {availableVersions.map((row) => (
          <option key={String(row.id)} value={String(row.id)}>
            {t("planner.namedState", {
              name: rowLabel(row),
              state: t(
                row.status === "draft"
                  ? "planner.draftStatus"
                  : row.status === "published"
                    ? "planner.publishedStatus"
                    : "planner.closedStatus",
              ),
            })}
          </option>
        ))}
      </Select>
    ) : (
      <BadgeGroup>
        <ValueText>{rowLabel(version)}</ValueText>
        <Badge kind="status">
          {t(
            version.status === "draft"
              ? "planner.draftStatus"
              : version.status === "published"
                ? "planner.publishedStatus"
                : "planner.closedStatus",
          )}
        </Badge>
      </BadgeGroup>
    )
  ) : undefined;
  if (!hasSchoolYear && !plans.isPending && !plans.isError && !availablePlans.length)
    return (
      <EmptyState
        title={t("planner.needYear")}
        description={t(can("school.manage") ? "planner.needYearHint" : "planner.askForYear")}
        action={
          can("school.manage") && (
            <ButtonLink href="/app/school?evidence=school_years">
              {t("planner.openYears")}
            </ButtonLink>
          )
        }
      />
    );
  return (
    <div className="ui-stack planner-workspace">
      {!(step === "versions" && workspace === "manual" && canvasFocus === "true") && (
        <Panel padded={false}>
          <PanelToolbar compact>
            <div className="ui-stack gap-3 w-full">
              <div className="planner-context-row">
                <div className="flex flex-wrap items-end gap-3">
                  {contextSelectors}
                  {availablePlans.length > 0 && (
                    <Popover
                      label={t("workspace.planActions")}
                      trigger={(props) => (
                        <NavigationButton
                          {...props}
                          size="default"
                          aria-label={t("workspace.planActions")}
                          title={t("workspace.planActions")}
                        >
                          <Settings2 size={18} aria-hidden="true" />
                        </NavigationButton>
                      )}
                    >
                      {(close) => (
                        <div className="ui-row-action-menu">
                          <Button
                            variant="secondary"
                            disabled={!hasSchoolYear}
                            onClick={() => {
                              close();
                              setCreatingPlan(true);
                            }}
                          >
                            {t("planner.createPlan")}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              close();
                              go("plans");
                            }}
                          >
                            {t("planner.managePlans")}
                          </Button>
                        </div>
                      )}
                    </Popover>
                  )}
                </div>
                <StepProgress
                  compactOnNarrow
                  label={t("planner.navigation")}
                  steps={phases.map((item) => t(item.titleKey))}
                  current={plannerPhase(step)}
                  onChange={(index) => go(phases[index]?.id ?? "prepare")}
                />
              </div>
              {phase.ids.length > 1 && (
                <SubNavigation
                  label={t("planner.subcategories")}
                  items={
                    phase.id === "versions"
                      ? [
                          ...assemblyNavigation.map((item) => ({
                            title: item.title,
                            icon: item.icon,
                            href: assemblyHref(item.id),
                            isActive: () =>
                              step === "versions" &&
                              (assemblyNavigation.some((view) => view.id === workspace)
                                ? workspace
                                : "manual") === item.id,
                          })),
                          {
                            title: t("planner.category.preferences"),
                            icon: Settings2,
                            href: stepHref("preferences"),
                            isActive: () => step === "preferences",
                          },
                        ]
                      : steps
                          .filter(
                            (item) =>
                              (phase.ids as readonly string[]).includes(item.id) &&
                              item.id !== "plans" &&
                              (item.id !== "groups" ||
                                can(getResource("teaching_groups").permission)),
                          )
                          .map((item) => ({
                            title: t(item.categoryKey),
                            icon: item.icon,
                            href: stepHref(item.id),
                            isActive: () =>
                              item.id === step || (step === "plans" && item.id === "prepare"),
                          }))
                  }
                />
              )}

              {plans.isError && <ErrorState error={plans.error} onRetry={plans.refetch} />}
              {isDraftArea && versions.isError && (
                <ErrorState error={versions.error} onRetry={versions.refetch} />
              )}
            </div>
          </PanelToolbar>
        </Panel>
      )}
      {step === "prepare" ? (
        <PlannerPreparation
          planId={activePlanId}
          plansLoading={plans.isPending}
          onOpen={go}
          onCreatePlan={() => setCreatingPlan(true)}
        />
      ) : step === "groups" ? (
        <PlanningGroups />
      ) : needsPlan && !plan ? (
        <EmptyState
          title={t("planner.needPlan")}
          description={t("planner.needPlanHint")}
          action={<Button onClick={() => setCreatingPlan(true)}>{t("planner.createPlan")}</Button>}
        />
      ) : (
        <>
          {section.ids.length > 1 && !["cycle", "calendar"].includes(step) && (
            <SubNavigation
              label={t("planner.subsection")}
              items={section.ids.map((id) => {
                const item = getResource(id);
                return {
                  title: item.title,
                  icon: item.icon ?? List,
                  href: stepHref(step, id),
                  isActive: () => id === resourceId,
                };
              })}
            />
          )}
          {step === "preferences" && versionControls && <Panel>{versionControls}</Panel>}
          {isDraftArea &&
            plan &&
            !versions.isPending &&
            !versions.isError &&
            !version &&
            (step === "review" ? (
              <EmptyState
                title={t("planner.noDraft")}
                description={t("planner.noDraftHint")}
                action={<Button onClick={() => go("versions")}>{t("planner.startDraft")}</Button>}
              />
            ) : (
              <StartTimetable
                planId={activePlanId}
                onCreate={() => setCreatingVersion(true)}
                onPrepare={() => go("prepare")}
              />
            ))}
          {step === "blocks" && plan && (
            <CommonTeachingBlocks
              key={activePlanId}
              planId={activePlanId}
              readOnly={!!plan.frozen_at}
              onPrepare={go}
            />
          )}
          {resource &&
            (!["timetable_entries", "timetable_preferences"].includes(resourceId) || version) && (
              <ReferenceScopeProvider
                key={`${resourceId}:${activePlanId}:${version?.id}`}
                value={{
                  teaching_cycle_weeks: { teaching_plan_id: activePlanId },
                  teaching_assignments: { teaching_plan_id: activePlanId },
                  ...(version ? { time_slots: { time_grid_id: version.time_grid_id } } : {}),
                }}
              >
                {resourceId === "timetable_entries" && version ? (
                  <TimetableEditor
                    key={String(version.id)}
                    planId={activePlanId}
                    version={version}
                    versionControls={versionControls}
                    onCreateVersion={() => setCreatingVersion(true)}
                    mode={step === "review" ? "review" : "edit"}
                    onReview={() => go("review")}
                    onEdit={() => go("versions")}
                    onPrepare={go}
                    onSelectVersion={(created) =>
                      setPlanId(String(created.teaching_plan_id), {
                        version: String(created.id),
                        step: step === "review" ? "prepare" : "versions",
                        loadAssignment: "",
                      })
                    }
                  />
                ) : resourceId === "timetable_preferences" && version ? (
                  <PlanningPreferences version={version} />
                ) : resourceId === "teaching_assignments" ? (
                  <TeachingLoads
                    planId={activePlanId}
                    readOnly={!!plan?.frozen_at}
                    onSetCycle={() => go("cycle")}
                  />
                ) : step === "calendar" && plan ? (
                  <AcademicCalendar key={String(plan.id)} plan={plan} />
                ) : step === "cycle" && plan ? (
                  <CycleDesigner
                    plan={plan}
                    onDirtyChange={setCycleDirty}
                    onSaved={() => setStep("groups", { plan: activePlanId, version: "", tab: "" })}
                  />
                ) : resourceId === "time_grids" ? (
                  <RelatedRecords
                    resourceId={resourceId}
                    renderSection={(_section, grid, locked) => (
                      <BellSchedule key={String(grid.id)} grid={grid} readOnly={locked} />
                    )}
                    sections={[
                      {
                        id: "time_slots",
                        parentField: "time_grid_id",
                        createLabel: t("planner.addPeriod"),
                      },
                    ]}
                  />
                ) : (
                  <ResourceManager
                    key={`${resourceId}:${activePlanId}:${version?.id}`}
                    resource={resource}
                    bound={bound}
                    readOnly={
                      resourceId === "timetable_preferences"
                        ? version?.status !== "draft"
                        : needsPlan && resourceId !== "timetable_versions" && !!plan?.frozen_at
                    }
                  />
                )}
              </ReferenceScopeProvider>
            )}
          {needsPlan &&
            !!plan?.frozen_at &&
            !["timetable_entries", "teaching_assignments"].includes(resourceId) && (
              <Panel>
                <p className="text-sm text-(--color-muted-foreground)">{t("planner.lockedHint")}</p>
              </Panel>
            )}
        </>
      )}
      {creatingPlan && (
        <RecordDialog
          title={t("planner.createPlan")}
          description={t("planner.needPlanHint")}
          fields={planFields}
          initial={planInitial}
          label={t("planner.createPlan")}
          onClose={() => setCreatingPlan(false)}
          onSave={createPlan}
        />
      )}
      {creatingVersion && plan && (
        <TimetableVersionDialog onClose={() => setCreatingVersion(false)} onSave={createVersion} />
      )}
    </div>
  );
}
