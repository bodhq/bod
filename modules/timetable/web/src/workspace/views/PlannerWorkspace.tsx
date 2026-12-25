import type { ReactNode } from "react";

import {
  ActionDropdown,
  Badge,
  BadgeGroup,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  MenuAction,
  NavigationButton,
  NavigationLink,
  Panel,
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
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { PlanningGroups } from "@bod/school";
import {
  CalendarDays,
  ChartNoAxesCombined,
  FolderOpen,
  GitCompareArrows,
  History,
  List,
  Settings2,
  WandSparkles,
} from "lucide-react";
import { useState } from "react";

import { ReadGrantsButton } from "../../access/views/ReadGrants";
import "../../planning/editor/styles.css";
import { TimetableEditor } from "../../planning/editor/views/TimetableEditor";
import { PlanningPreferences } from "../../planning/preferences/views/PlanningPreferences";
import { TimetableVersionDialog } from "../../planning/versions/components/TimetableVersionDialog";
import { BellSchedule } from "../../preparation/bells/views/BellSchedule";
import { CommonTeachingBlocks } from "../../preparation/blocks/views/CommonTeachingBlocks";
import { AcademicCalendar } from "../../preparation/calendar/views/AcademicCalendar";
import { CycleDesigner } from "../../preparation/cycles/views/CycleDesigner";
import { useTeachingLoadDrafts } from "../../preparation/teaching-loads/hooks/useTeachingLoadDrafts";
import { TeachingLoads } from "../../preparation/teaching-loads/views/TeachingLoads";
import { StartTimetable } from "../../preparation/views/StartTimetable";
import { usePlannerWorkspace } from "../hooks/usePlannerWorkspace";
import { phases, plannerPhase, steps } from "../planner-navigation";

export function PlannerWorkspace({
  yearSelector,
  onDirtyChange,
}: {
  yearSelector?: ReactNode;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const scope = useRecordScope();
  const [workspace] = useQueryValue("workspace", "manual");
  const [contextOpen, setContextOpen] = useState(false);
  const [batchPlan, setBatchPlan] = useState("");
  const [canvasFocus] = useQueryValue("canvasFocus");
  const [editorGroup] = useQueryValue("group");
  const {
    getResource,
    hasSchoolYear,
    stepHref,
    assemblyGroup,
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
  const drafts = useTeachingLoadDrafts(activePlanId);
  const canManageGroups = can(getResource("teaching_groups").permission);
  const go = (value: string, assignmentId?: string) => {
    if (value !== step || assignmentId)
      navigate(() =>
        setStep(value, {
          plan: activePlanId,
          ...(version ? { version: String(version.id) } : {}),
          tab: "",
          loadAssignment: assignmentId ?? "",
          loadGroup:
            value === "teaching" && step === "versions" && !assignmentId && editorGroup !== "all"
              ? editorGroup
              : "",
          groupClass: "",
          record: "",
          section: "",
          ...(value === "versions" && assemblyGroup
            ? { group: assemblyGroup, teacher: "", lessonSearch: "", room: "", placement: "" }
            : {}),
          ...(value === "versions" &&
          (step === "prepare" || step === "review" || assemblyGroup || assignmentId)
            ? { workspace: "manual", generationRun: "" }
            : {}),
        }),
      );
  };
  const phase = phases[plannerPhase(step)] ?? phases[0];
  const isDraftArea = ["versions", "preferences", "review"].includes(step);
  const versionControls = version ? (
    availableVersions.length > 1 ? (
      <Select
        searchable
        label={t("planner.draft")}
        fieldWidth="standard"
        value={String(version?.id ?? "")}
        onValueChange={(id) => setVersionId(id, { generationRun: "", placement: "" })}
      >
        {availableVersions.map((row) => {
          const state = t(
            row.status === "draft"
              ? "planner.draftStatus"
              : row.status === "published"
                ? "planner.publishedStatus"
                : "planner.closedStatus",
          );
          return (
            <option key={String(row.id)} value={String(row.id)} data-category={state}>
              {t("planner.namedState", { name: rowLabel(row), state })}
            </option>
          );
        })}
      </Select>
    ) : undefined
  ) : undefined;
  const contextSelectors = (
    <>
      {yearSelector}
      {availablePlans.length > 1 ? (
        <Select
          searchable
          label={t("planner.plan")}
          fieldWidth="standard"
          value={activePlanId}
          onValueChange={(value) =>
            navigate(() =>
              setPlanId(value, {
                version: "",
                group: "",
                teacher: "",
                lessonSearch: "",
                room: "",
                cycleWeek: "",
                tab: "",
                generationRun: "",
                placement: "",
                loadGroup: "",
                loadAssignment: "",
              }),
            )
          }
        >
          {availablePlans.map((row) => (
            <option
              data-category={t(row.frozen_at ? "planner.lockedPlans" : "planner.openPlans")}
              key={String(row.id)}
              value={String(row.id)}
            >
              {rowLabel(row)}
              {row.frozen_at ? `, ${t("planner.locked")}` : ""}
            </option>
          ))}
        </Select>
      ) : plan ? (
        <BadgeGroup className="planner-current-plan">
          <ValueText>{rowLabel(plan)}</ValueText>
          {!!plan.frozen_at && <Badge kind="locked">{t("planner.locked")}</Badge>}
        </BadgeGroup>
      ) : null}
      {isDraftArea && versionControls}
    </>
  );
  const editingLoads =
    step === "teaching" &&
    !!plan &&
    !plan.frozen_at &&
    can("timetable.edit") &&
    batchPlan === activePlanId;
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
  if (!hasSchoolYear && !plans.isPending && !plans.isError && !availablePlans.length)
    return (
      <EmptyState
        title={t("planner.needYear")}
        description={t(can("school.manage") ? "planner.needYearHint" : "planner.askForYear")}
        action={
          can("school.manage") && (
            <NavigationLink href="/app/school?evidence=school_years">
              {t("planner.openYears")}
            </NavigationLink>
          )
        }
      />
    );
  return (
    <div className="ui-stack planner-workspace">
      {!editingLoads &&
        !(step === "versions" && workspace === "manual" && canvasFocus === "true") && (
          <Panel>
            <div className="ui-stack gap-3 w-full planner-header">
              {!can("timetable.read") && (
                <div className="page-actions">
                  <ReadGrantsButton />
                </div>
              )}
              <div className="planner-context-row">
                <NavigationButton
                  className="planner-context-switch"
                  size="default"
                  title={t("studio.planNavigation")}
                  aria-controls="planner-context-selectors"
                  aria-expanded={contextOpen}
                  onClick={() => setContextOpen((value) => !value)}
                >
                  <FolderOpen aria-hidden="true" size={18} />
                  {[
                    scope?.interval.label,
                    plan && rowLabel(plan),
                    isDraftArea && version && rowLabel(version),
                  ]
                    .filter(Boolean)
                    .join(", ") || t("studio.planNavigation")}
                </NavigationButton>
                <div className="planner-context-selectors" id="planner-context-selectors">
                  {contextSelectors}
                  {availablePlans.length > 0 && (
                    <div className="planner-plan-actions">
                      <ActionDropdown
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
                          <>
                            <MenuAction
                              aria-label={t("planner.createPlan")}
                              disabled={!hasSchoolYear}
                              onClick={() => {
                                close();
                                setCreatingPlan(true);
                              }}
                            >
                              {t("planner.createPlan")}
                            </MenuAction>
                            <MenuAction
                              aria-label={t("planner.managePlans")}
                              onClick={() => {
                                close();
                                go("plans");
                              }}
                            >
                              {t("planner.managePlans")}
                            </MenuAction>
                          </>
                        )}
                      </ActionDropdown>
                    </div>
                  )}
                </div>
                <StepProgress
                  density="compact"
                  label={t("planner.navigation")}
                  steps={phases.map((item) => {
                    if (item.id === "review") {
                      if (version?.status === "published") return t("review.publishedStep");
                      if (version?.status === "archived") return t("review.archivedStep");
                    }
                    return t(item.titleKey);
                  })}
                  current={plannerPhase(step)}
                  onChange={(index) => {
                    const next = phases[index];
                    if (next) go(next.id);
                  }}
                />
              </div>
              {phase.ids.length > 1 && (
                <SubNavigation
                  label={t("planner.subcategories")}
                  items={
                    phase.id === "versions"
                      ? [
                          ...assemblyNavigation.map((item) => ({
                            id: `timetable-assembly-${item.id}`,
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
                            id: "timetable-assembly-preferences",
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
                              (item.id !== "groups" || canManageGroups),
                          )
                          .map((item) => ({
                            title: t(item.categoryKey),
                            icon: item.icon,
                            href: stepHref(item.id),
                            isActive: () => item.id === step,
                          }))
                  }
                />
              )}

              {plans.isError && <ErrorState error={plans.error} onRetry={plans.refetch} />}
              {isDraftArea && versions.isError && (
                <ErrorState error={versions.error} onRetry={versions.refetch} />
              )}
            </div>
          </Panel>
        )}
      {drafts.count > 0 && step !== "teaching" && (
        <Panel>
          <div className="page-actions">
            <NavigationButton size="default" onClick={() => go("teaching")}>
              {t("loads.unsaved", { count: drafts.count })}
            </NavigationButton>
            <ValueText>{t("loads.sessionHint")}</ValueText>
          </div>
        </Panel>
      )}
      {step === "groups" ? (
        <PlanningGroups
          planId={activePlanId}
          onOpenLoads={
            plan
              ? (id) =>
                  setStep("teaching", {
                    plan: activePlanId,
                    loadGroup: id,
                    planningGroup: id,
                    loadAssignment: "",
                    groupClass: "",
                    tab: "",
                  })
              : undefined
          }
        />
      ) : needsPlan && plans.isPending ? (
        <LoadingState>{t("planner.loading")}</LoadingState>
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
                onPrepare={go}
              />
            ))}
          {step === "prepare" && plan && <StartTimetable planId={activePlanId} onPrepare={go} />}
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
                    onCreateVersion={() => setCreatingVersion(true)}
                    mode={step === "review" ? "review" : "edit"}
                    onReview={() => go("review")}
                    onEdit={() => go("versions")}
                    onPrepare={go}
                    onSelectVersion={(created) =>
                      setPlanId(String(created.teaching_plan_id), {
                        version: String(created.id),
                        step: "versions",
                        workspace: "manual",
                        generationRun: "",
                        loadAssignment: "",
                      })
                    }
                  />
                ) : resourceId === "timetable_preferences" && version ? (
                  <PlanningPreferences version={version} />
                ) : resourceId === "teaching_assignments" ? (
                  <TeachingLoads
                    key={activePlanId}
                    drafts={drafts}
                    editingBatch={editingLoads}
                    setBatchPlan={setBatchPlan}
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
                    onSaved={() =>
                      setStep(canManageGroups ? "groups" : "teaching", {
                        plan: activePlanId,
                        version: "",
                        tab: "",
                        groupClass: "",
                        loadGroup: "",
                        loadAssignment: "",
                      })
                    }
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
