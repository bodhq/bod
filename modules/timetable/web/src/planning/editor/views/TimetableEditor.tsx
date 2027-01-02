import type { Row, RowAction } from "@bod/core";
import type { ReactNode } from "react";
import type { AnalysisPosition } from "../../analysis/hooks/useTimetableAnalysis";

import {
  ActionDropdown,
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  MenuAction,
  i18n as moduleI18n,
  NavigationButton,
  Panel,
  request,
  resourcePath,
  rowLabel,
  Skeleton,
  Stack,
  SupportingText,
  useAuthStore,
  useCommandSession,
  useQueryValue,
  useTranslation,
  ValueText,
  WorkflowDialog,
  WorkspaceHeader,
} from "@bod/core";
import {
  ArrowLeftRight,
  Ellipsis,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

import { TimetableGrid } from "../../../grid/components/TimetableGrid";
import { TimetableLesson } from "../../../grid/components/TimetableLesson";
import { useTimetableLayout } from "../../../grid/hooks/useTimetableLayout";
import { weekdays } from "../../../grid/names";
import { TimetableGuide } from "../../../workspace/components/TimetableGuide";
import { TimetableAnalysis } from "../../analysis/views/TimetableAnalysis";
import { TimetableGeneration } from "../../generation/views/TimetableGeneration";
import { CloneVersionDialog } from "../../versions/components/CloneVersionDialog";
import { PlacementHistory } from "../../versions/components/PlacementHistory";
import { PublicationChecks } from "../../versions/components/PublicationChecks";
import { PublishDialog } from "../../versions/components/PublishDialog";
import { TimetableVersionDialog } from "../../versions/components/TimetableVersionDialog";
import { VersionComparison } from "../../versions/components/VersionComparison";
import { canvasGrid } from "../canvas-grid";
import { EditorProgress } from "../components/EditorProgress";
import { EditorScope } from "../components/EditorScope";
import { PlacementDialog } from "../components/PlacementDialog";
import { PlacementInspector } from "../components/PlacementInspector";
import { PlacementRecommendations } from "../components/PlacementRecommendations";
import { PlacementReview } from "../components/PlacementReview";
import { PlanningLunch } from "../components/PlanningLunch";
import { TeachingBacklog } from "../components/TeachingBacklog";
import { TimetableCanvas } from "../components/TimetableCanvas";
import { useCanvasFullscreen } from "../hooks/useCanvasFullscreen";
import { useLessonDrag } from "../hooks/useLessonDrag";
import { useLessonSwap } from "../hooks/useLessonSwap";
import { useTimetableStudio } from "../hooks/useTimetableStudio";

function EditorWorkbench({
  pane,
  children,
  scope,
}: {
  pane: "calendar" | "work";
  children: ReactNode;
  scope: ReactNode;
}) {
  const { containerRef, fitsSidebar } = useTimetableLayout();
  return (
    <>
      {scope}
      <div ref={containerRef} className="planner-assembly">
        <div className="planner-workbench" data-pane={fitsSidebar ? undefined : pane}>
          {children}
        </div>
      </div>
    </>
  );
}

export function TimetableEditor(props: Parameters<typeof EditorSession>[0]) {
  const session = useAuthStore((state) => state.sessionVersion);
  return (
    <EditorSession key={JSON.stringify([session, props.planId, props.version.id])} {...props} />
  );
}

function EditorSession({
  planId,
  version: initialVersion,
  onSelectVersion,
  mode = "edit",
  onReview,
  onEdit,
  onPrepare,
  onCreateVersion,
}: {
  onCreateVersion?: () => void;
  planId: string;
  version: Row;
  onSelectVersion?: (version: Row) => void;
  mode?: "edit" | "review";
  onReview?: () => void;
  onEdit?: () => void;
  onPrepare?: (step: string, assignmentId?: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const checkSession = useCommandSession();
  // editor se pri zmene varianty vytvori znovu, navrat plati jen pro tuto variantu
  const [analysisPosition, rememberPosition] = useState<AnalysisPosition>();
  const [requestedWorkspace, setWorkspace] = useQueryValue("workspace", "manual");
  const workspace = ["manual", "generate", "history", "compare", "analysis"].includes(
    requestedWorkspace,
  )
    ? requestedWorkspace
    : "manual";
  const screen = useCanvasFullscreen(mode === "edit" && workspace === "manual");
  const { pane, setPane } = screen;
  const calendar = useRef<HTMLDivElement>(null);
  const paneSwitch = useRef<HTMLDivElement>(null);
  const showCalendar = () => {
    const mobile = !calendar.current?.offsetWidth;
    setPane("calendar");
    if (mobile)
      requestAnimationFrame(() => {
        paneSwitch.current?.scrollIntoView({ block: "start" });
        calendar.current
          ?.querySelector<HTMLElement>(
            ".timetable-day-picker input:checked, .planner-place, .timetable-lesson-content",
          )
          ?.focus();
      });
  };
  const panelLabel = t(screen.panel ? "studio.hidePanel" : "studio.showPanel");
  const analyzing = mode === "edit" && workspace === "analysis";
  const generating = mode === "edit" && workspace === "generate";
  const history = mode === "edit" && workspace === "history";
  const comparing = mode === "edit" && workspace === "compare";
  const studio = useTimetableStudio({
    planId,
    version: initialVersion,
    diagnosticsEnabled: mode === "review",
  });
  const swap = useLessonSwap(studio, mode === "edit" && workspace === "manual");
  const drag = useLessonDrag(
    studio,
    mode === "edit" && workspace === "manual" && !swap.active,
    () => {
      setPane("calendar");
      requestAnimationFrame(() => paneSwitch.current?.scrollIntoView({ block: "start" }));
    },
    () => setPane("work"),
  );
  const {
    data,
    version,
    planning,
    workflows,
    can,
    refresh,
    editingVersion,
    setEditingVersion,
    groupId,
    teacherId,
    preferredTime,
    editor,
    setEditor,
    workflowId,
    setWorkflowId,
    showChecks,
    writable,
    weeks,
    week,
    assignments,
    slots,
    context,
    label,
  } = studio;
  if (data.loading) {
    if (mode !== "edit" || workspace !== "manual")
      return <LoadingState layout="detail">{t("studio.loading")}</LoadingState>;
    const grid = canvasGrid(studio.days, slots, moduleI18n.resolvedLanguage);
    return (
      <LoadingState
        placeholder={
          <div className="planner-editor" data-workspace="manual">
            <EditorWorkbench
              pane={pane}
              scope={
                <div className="planner-scope ui-filter-surface" data-cycle>
                  <Skeleton variant="control" />
                  <Skeleton variant="control" />
                  <Skeleton variant="control" />
                  <div className="planner-scope-actions">
                    <Skeleton variant="control" />
                  </div>
                </div>
              }
            >
              <Panel
                scrollable="pane"
                className="planner-side ui-context-pane ui-stack"
                data-compact="true"
                data-sticky
                padded={false}
              >
                <Skeleton variant="title" />
                <Skeleton variant="control" />
                <div className="planner-side-content ui-stack" data-compact>
                  <Skeleton variant="title" />
                  <Skeleton count={3} />
                </div>
              </Panel>
              <div className="planner-canvas-pane">
                <TimetableGrid
                  compact
                  pending
                  actions={
                    <div className="planner-canvas-actions">
                      <Skeleton variant="control" />
                    </div>
                  }
                  label={t("studio.canvas")}
                  days={grid.days}
                  periods={slots.length ? grid.periods : []}
                  renderCell={() => <TimetableLesson pending title="" />}
                />
              </div>
            </EditorWorkbench>
          </div>
        }
      >
        {t("studio.loading")}
      </LoadingState>
    );
  }
  if (data.error) return <ErrorState error={data.error} onRetry={data.retry} />;
  const workflow = workflows.find((row) => row.id === workflowId);
  const cloneAction = workflows.find((row) => row.id === "clone");
  const canClone = !!cloneAction && can(cloneAction.permission);
  const versionActions: RowAction[] = [
    ...(writable
      ? [{ label: t("studio.versionSettings"), onClick: () => setEditingVersion(true) }]
      : []),
    ...(onCreateVersion ? [{ label: t("planner.newDraft"), onClick: onCreateVersion }] : []),
    ...["clone", ...(version.status === "published" ? ["close"] : [])].flatMap((id) => {
      const action = workflows.find((row) => row.id === id);
      return action && can(action.permission) && !(id === "clone" && !writable && canClone)
        ? [
            {
              label: action.title,
              tone: typeof action.tone === "function" ? action.tone(version) : action.tone,
              onClick: () => setWorkflowId(id),
            },
          ]
        : [];
    }),
  ];
  const swapAssignment =
    swap.source && assignments.find((row) => row.id === swap.source?.teaching_assignment_id);
  const swapWeek = weeks.find((row) => row.id === swap.source?.cycle_week_id);
  const swapLabel =
    swap.source && swapAssignment
      ? [
          label(swapAssignment),
          weeks.length > 1 ? swapWeek?.code : undefined,
          t("studio.lessonTime", {
            day: weekdays()[Number(swap.source.day_of_week) - 1] ?? "",
            position: slots.find((row) => row.id === swap.source?.time_slot_id)?.position ?? "",
          }),
        ]
          .filter(Boolean)
          .join(", ")
      : "";
  const locatePlacement = (id: string, week: string) => {
    const entry = studio.entries.find((row) => row.id === id);
    const assignment = assignments.find((row) => row.id === entry?.teaching_assignment_id);
    studio.clearSelection();
    studio.setShowChecks(false);
    setWorkspace("manual", {
      group: String(assignment?.group_id ?? "all"),
      teacher: "",
      cycleWeek: String(entry?.cycle_week_id ?? week),
      placement: id,
    });
    onEdit?.();
  };
  return (
    <section
      className="planner-editor"
      data-workspace={mode === "edit" ? workspace : "review"}
      data-fullscreen-workspace={screen.active || undefined}
      data-canvas-only={(screen.active && !screen.panel) || undefined}
    >
      {screen.active && (
        <WorkspaceHeader
          leading={
            <NavigationButton
              title={panelLabel}
              aria-label={panelLabel}
              aria-expanded={screen.panel}
              onClick={screen.togglePanel}
            >
              {screen.panel ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </NavigationButton>
          }
          title={
            <span className="planner-screen-title">
              {[
                groupId && studio.name(groupId, "teaching_groups", t("studio.group")),
                teacherId && studio.name(teacherId, "users", t("studio.teacher")),
                !groupId && !teacherId && t("workspace.allGroups"),
                weeks.length > 1 && week && t("loads.week", { code: week.code }),
                rowLabel(version),
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
          }
          actions={
            <NavigationButton
              ref={screen.close}
              title={t("studio.restoreWorkspace")}
              aria-label={t("studio.restoreWorkspace")}
              onClick={screen.exit}
            >
              <Minimize2 size={18} />
            </NavigationButton>
          }
        />
      )}
      {planning.errors.length > 0 && (
        <ErrorState
          title={moduleI18n.t("timetable:copy.somePlanningDataCouldNotBeLoaded")}
          message={moduleI18n.t("timetable:copy.groupOrRoomChecksAreIncomplete")}
          onRetry={planning.retry}
        />
      )}
      {!planning.loading && !planning.membershipAvailable && (
        <Panel as="div">
          <SupportingText tone="warning">
            {moduleI18n.t("timetable:copy.studentOverlapsBetweenGroups")}{" "}
            {planning.loading
              ? moduleI18n.t("timetable:copy.areLoading")
              : moduleI18n.t("timetable:copy.areUnverifiedBecauseGroupMembershipIsUnavailable")}
            {moduleI18n.t("timetable:copy.teachersIdenticalGroupsAndOccupiedRoomsAre")}
          </SupportingText>
        </Panel>
      )}
      {(mode === "review" || showChecks) && (
        <PublicationChecks
          key={String(version.id)}
          onPrepare={onPrepare}
          model={studio}
          onEdit={onEdit}
          onLocate={locatePlacement}
          dismissible={mode !== "review"}
        />
      )}
      {mode === "review" || workspace !== "manual" ? null : !week || !slots.length ? (
        <EmptyState
          title={
            !week
              ? moduleI18n.t("timetable:copy.cycleWeeksAreMissing")
              : moduleI18n.t("timetable:copy.bellSchedulePeriodsAreMissing")
          }
        >
          {moduleI18n.t("timetable:copy.addTheWeekCycleAndBellSchedule")}
          {onPrepare && (
            <Button onClick={() => onPrepare(!week ? "cycle" : "setup")}>
              {t(!week ? "planner.complete.cycle" : "planner.complete.setup")}
            </Button>
          )}
        </EmptyState>
      ) : !assignments.length ? (
        <EmptyState
          title={t("studio.noAssignments")}
          description={t("studio.noAssignmentsHint")}
          action={
            onPrepare && (
              <Button onClick={() => onPrepare("teaching")}>{t("planner.step.teaching")}</Button>
            )
          }
        />
      ) : (
        <EditorWorkbench
          scope={<EditorScope model={studio} />}
          pane={
            screen.active && !screen.panel
              ? "calendar"
              : studio.visibleAssignments.length || swap.active
                ? pane
                : "calendar"
          }
        >
          {(studio.visibleAssignments.length > 0 || swap.active) && (
            <div className="planner-pane-switch" ref={paneSwitch}>
              <ChoiceGroup
                variant="filter"
                stretch
                label={t("studio.canvas")}
                value={pane}
                onChange={setPane}
                options={[
                  { value: "calendar", label: t("studio.calendarPane") },
                  {
                    value: "work",
                    label:
                      writable && studio.remaining > 0
                        ? t("studio.pendingPane", { count: studio.remaining })
                        : t(writable ? "studio.assignmentPane" : "studio.viewPane"),
                  },
                ]}
              />
            </div>
          )}
          <Panel
            scrollable="pane"
            className="planner-side ui-context-pane ui-stack"
            data-compact="true"
            data-sticky
            padded={false}
            inert={screen.active && !screen.panel}
          >
            <div className="planner-side-content ui-stack" data-compact>
              {!!studio.visibleAssignments.length && !studio.selected && !swap.active && (
                <EditorProgress
                  model={studio}
                  onPrepare={onPrepare}
                  onInspect={(id) => {
                    setPane("calendar");
                    studio.setInspectedId(id);
                  }}
                />
              )}
              {writable &&
                (!!studio.visibleAssignments.length || swap.active) &&
                (swap.active ? (
                  <Stack spacing="related">
                    <strong>{t("commands.swap")}</strong>

                    <SupportingText>{t("commands.swapHint")}</SupportingText>
                    {swap.source && context.membershipAvailable && (groupId || teacherId) && (
                      <p>{t("swap.warning")}</p>
                    )}
                    <NavigationButton
                      size="default"
                      aria-label={t("swap.cancel")}
                      onClick={swap.cancel}
                    >
                      {t("swap.cancel")}
                    </NavigationButton>
                  </Stack>
                ) : (
                  <TeachingBacklog drag={drag} model={studio} onChoose={showCalendar} />
                ))}
            </div>
          </Panel>
          <div className="planner-canvas-pane" ref={calendar}>
            {!studio.visibleAssignments.length && !swap.active ? (
              <EmptyState
                title={t("studio.noMatchingScope")}
                action={
                  <div className="page-actions">
                    {onPrepare && !teacherId && groupId && (
                      <NavigationButton size="default" onClick={() => onPrepare("teaching")}>
                        {t("planner.step.teaching")}
                      </NavigationButton>
                    )}
                    <NavigationButton size="default" onClick={studio.resetFilters}>
                      {t("studio.resetFilters")}
                    </NavigationButton>
                  </div>
                }
              />
            ) : (
              <TimetableCanvas
                drag={drag}
                editing={studio}
                model={studio}
                swap={swap}
                actions={
                  swap.active ? (
                    <div className="planner-selection" data-swap>
                      <p role="status">
                        {swapLabel && (
                          <strong>
                            {swapLabel}
                            <ArrowLeftRight
                              className="inline mx-2"
                              size={16}
                              aria-hidden="true"
                            />{" "}
                          </strong>
                        )}
                        {swap.error && <ValueText tone="warning">{swap.error} </ValueText>}
                        {t(swap.source ? "swap.second" : "swap.first")}
                      </p>
                      <NavigationButton
                        title={t("swap.cancel")}
                        aria-label={t("swap.cancel")}
                        onClick={swap.cancel}
                      >
                        <X size={18} />
                      </NavigationButton>
                    </div>
                  ) : (
                    <>
                      {studio.selected && writable && (
                        <div className="planner-selection">
                          <p role="status">
                            {t(studio.moving ? "studio.moving" : "studio.placing", {
                              subject: studio.label(studio.selected),
                            })}
                          </p>
                          <NavigationButton
                            title={t(studio.moving ? "studio.cancelMove" : "studio.clearSelection")}
                            aria-label={t(
                              studio.moving ? "studio.cancelMove" : "studio.clearSelection",
                            )}
                            onClick={studio.clearSelection}
                          >
                            <X size={18} />
                          </NavigationButton>
                        </div>
                      )}
                      <div className="planner-edit-actions">
                        <TimetableGuide compact />
                        <PlanningLunch
                          model={studio}
                          onRules={onPrepare ? () => onPrepare("preferences") : undefined}
                        />
                        {writable && (
                          <NavigationButton
                            size="default"
                            aria-label={t("commands.swap")}
                            title={t("commands.swap")}
                            onClick={() => {
                              swap.start(studio.moving ?? undefined);
                              requestAnimationFrame(() =>
                                calendar.current
                                  ?.querySelector<HTMLButtonElement>(".timetable-lesson-content")
                                  ?.focus({ preventScroll: true }),
                              );
                            }}
                            disabled={!studio.entries.some((entry) => !entry.is_locked)}
                          >
                            <ArrowLeftRight size={18} />
                            <span className="planner-tool-label">{t("commands.swap")}</span>
                          </NavigationButton>
                        )}
                        {!screen.active && (
                          <NavigationButton
                            ref={screen.trigger}
                            size="default"
                            aria-label={t("studio.expandWorkspace")}
                            title={t("studio.expandWorkspace")}
                            onClick={screen.enter}
                          >
                            <Maximize2 size={18} />
                            <span className="planner-focus-label">
                              {t("studio.expandWorkspace")}
                            </span>
                          </NavigationButton>
                        )}
                        {versionActions.length > 0 && (
                          <ActionDropdown
                            label={t("studio.versionActions")}
                            align="end"
                            trigger={(props) => (
                              <NavigationButton
                                {...props}
                                aria-label={t("studio.versionActions")}
                                title={t("studio.versionActions")}
                              >
                                <Ellipsis size={18} />
                              </NavigationButton>
                            )}
                          >
                            {(close) => (
                              <>
                                {versionActions.map((action) => (
                                  <MenuAction
                                    key={action.label}
                                    aria-label={action.label}
                                    tone={action.tone}
                                    onClick={() => {
                                      close();
                                      action.onClick();
                                    }}
                                  >
                                    {action.label}
                                  </MenuAction>
                                ))}
                              </>
                            )}
                          </ActionDropdown>
                        )}
                        {((!writable && canClone) || onReview) && (
                          <div className="planner-edit-steps">
                            {!writable && canClone && cloneAction && (
                              <Button
                                title={cloneAction.title}
                                onClick={() => setWorkflowId("clone")}
                              >
                                <span className="planner-clone-label">{cloneAction.title}</span>
                                <span className="planner-clone-short">
                                  {t("studio.shortClone")}
                                </span>
                              </Button>
                            )}
                            {onReview && (
                              <Button
                                variant={!writable && canClone ? "secondary" : "primary"}
                                onClick={onReview}
                                aria-label={t("studio.review")}
                                title={t("studio.review")}
                              >
                                <span className="planner-tool-label">{t("studio.review")}</span>
                                <span className="planner-tool-short">
                                  {t("studio.shortReview")}
                                </span>
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )
                }
              />
            )}
          </div>
        </EditorWorkbench>
      )}
      {comparing && (
        <VersionComparison
          embedded
          versionId={String(version.id)}
          onClose={() => setWorkspace("manual")}
        />
      )}

      <PlacementInspector
        model={studio}
        onSwap={mode === "edit" && workspace === "manual" ? swap.start : undefined}
      />
      {editor && (
        <PlacementDialog
          subject={studio.subject}
          key={`${editor.existing?.id}:${editor.initial.day_of_week}:${editor.initial.time_slot_id}`}
          initial={editor.initial}
          existing={editor.existing}
          assignments={assignments}
          choices={studio.visibleAssignments}
          progressFor={studio.progressFor}
          weekLabel={String(
            weeks.find((row) => row.id === editor.initial.cycle_week_id)?.code ?? "",
          )}
          entries={editor.entries}
          blockMembers={planning.rows("teaching_block_members")}
          context={context}
          roomsAvailable={planning.available("rooms")}
          label={(row) =>
            t("studio.assignmentLabel", {
              subject: studio.subject(row),
              group: studio.group(row),
              teacher: studio.name(row.teacher_id, "users", t("studio.teacher")),
            })
          }
          preferredTime={preferredTime}
          onClose={() => setEditor(null)}
          onSave={async (values, rows) =>
            studio.reviewPlacement(values, rows, editor.existing, editor)
          }
        />
      )}
      {studio.placementDraft && (
        <PlacementReview
          model={studio}
          initial={studio.placementDraft}
          swapCount={swap.active ? swap.count : undefined}
          onClose={() => {
            studio.setPlacementDraft(null);
            swap.cancel();
          }}
          onBack={swap.active ? () => studio.setPlacementDraft(null) : studio.revisePlacement}
          onSaved={() => {
            swap.cancel();
            studio.setPlacementDraft(null);
            studio.clearSelection();
            if (studio.inspected) studio.setInspectedId("");
          }}
        />
      )}
      {studio.recommendations && (
        <PlacementRecommendations
          model={studio}
          onClose={() => studio.setRecommendations(false)}
          onChoose={(draft) => {
            studio.setRecommendations(false);
            studio.setPlacementDraft(draft);
          }}
        />
      )}
      {analyzing && (
        <TimetableAnalysis
          position={analysisPosition}
          rememberPosition={rememberPosition}
          context={studio}
          embedded
          versionId={String(version.id)}
          onClose={() => setWorkspace("manual")}
          onLocate={locatePlacement}
          onPrepare={
            onPrepare
              ? (step) => {
                  setWorkspace("manual");
                  onPrepare(step);
                }
              : undefined
          }
        />
      )}
      {editingVersion && writable && (
        <TimetableVersionDialog
          key={`validity:${version.id}`}
          version={version}
          requirePeriod={
            (mode === "review" || showChecks) &&
            (!version.valid_from ||
              !!studio.publication?.issues.some(
                (issue) => issue.reason === "validity_start" || issue.reason === "validity_end",
              ))
          }
          onClose={() => setEditingVersion(false)}
          onSave={async (body) => {
            checkSession();
            const versions = studio.getResource("timetable_versions");
            if (!versions.parsePatch) return;
            await request("PATCH", resourcePath(versions, version), {
              body: versions.parsePatch(body),
            });
            checkSession();
            await refresh();
            setEditingVersion(false);
          }}
        />
      )}
      {generating && (
        <TimetableGeneration
          onCopy={canClone ? () => setWorkflowId("clone") : undefined}
          model={studio}
          onClose={() => setWorkspace("manual")}
          onReview={onReview}
          onPrepare={
            onPrepare
              ? (step, assignmentId) => {
                  setWorkspace("manual");
                  onPrepare(step, assignmentId);
                }
              : undefined
          }
        />
      )}
      {history && (
        <PlacementHistory embedded model={studio} onClose={() => setWorkspace("manual")} />
      )}
      {workflow?.id === "publish" && data.overview && (
        <PublishDialog
          overview={data.overview}
          from={String(version.valid_from ?? studio.scope?.interval.start ?? "")}
          to={String(version.valid_to ?? studio.scope?.interval.end ?? "")}
          warnings={studio.additionalDiagnostics.filter((issue) => issue.severity !== "error")}
          context={{
            assignments: studio.assignments,
            subject: studio.subject,
            group: studio.group,
            name: studio.name,
            entries: studio.entries,
            terms: { slots: studio.slots, weeks: studio.weeks },
          }}
          onClose={() => setWorkflowId("")}
          onReview={() => {
            setWorkflowId("");
            studio.setShowChecks(true);
            void studio.refresh();
          }}
        />
      )}
      {workflow?.id === "clone" && (
        <CloneVersionDialog
          workflow={workflow}
          version={version}
          revision={data.overview?.revision ?? ""}
          onClose={() => setWorkflowId("")}
          onComplete={(result) => {
            if (workflow.id === "clone") onSelectVersion?.(result);
          }}
        />
      )}
      {workflow && !["clone", "publish"].includes(workflow.id) && (
        <WorkflowDialog workflow={workflow} row={version} onClose={() => setWorkflowId("")} />
      )}
    </section>
  );
}
