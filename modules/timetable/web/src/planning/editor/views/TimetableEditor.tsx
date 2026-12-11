import type { Row, RowAction } from "@bod/core";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  NavigationButton,
  Panel,
  RowActions,
  request,
  resourcePath,
  Select,
  useQueryValue,
  useTranslation,
  ValueText,
  WorkflowDialog,
} from "@bod/core";
import { Maximize2, Minimize2 } from "lucide-react";
import { useState } from "react";

import { TimetableGuide } from "../../../workspace/TimetableGuide";
import { TimetableAnalysis } from "../../analysis/views/TimetableAnalysis";
import { TimetableGeneration } from "../../generation/views/TimetableGeneration";
import { CloneVersionDialog } from "../../versions/components/CloneVersionDialog";
import { PlacementHistory } from "../../versions/components/PlacementHistory";
import { PublicationChecks } from "../../versions/components/PublicationChecks";
import { PublishDialog } from "../../versions/components/PublishDialog";
import { TimetableVersionDialog } from "../../versions/components/TimetableVersionDialog";
import { VersionComparison } from "../../versions/components/VersionComparison";
import { PlacementDialog } from "../components/PlacementDialog";
import { PlacementInspector, PlacementTools } from "../components/PlacementInspector";
import { PlacementRecommendations } from "../components/PlacementRecommendations";
import { type PlacementDraft, PlacementReview } from "../components/PlacementReview";
import { PlacementSwap } from "../components/PlacementSwap";
import { PlanningLunch } from "../components/PlanningLunch";
import { TeachingBacklog } from "../components/TeachingBacklog";
import { TimetableCanvas } from "../components/TimetableCanvas";
import { useTimetableStudio } from "../hooks/useTimetableStudio";

export function TimetableEditor({
  planId,
  version: initialVersion,
  onSelectVersion,
  mode = "edit",
  onReview,
  onEdit,
  onPrepare,
  versionControls,
  onCreateVersion,
}: {
  versionControls?: import("react").ReactNode;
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
  const [requestedWorkspace, setWorkspace] = useQueryValue("workspace", "manual");
  const [canvasFocus, setCanvasFocus] = useQueryValue("canvasFocus");
  const workspace = ["manual", "generate", "history", "compare", "analysis"].includes(
    requestedWorkspace,
  )
    ? requestedWorkspace
    : "manual";
  const analyzing = mode === "edit" && workspace === "analysis";
  const generating = mode === "edit" && workspace === "generate";
  const history = mode === "edit" && workspace === "history";
  const comparing = mode === "edit" && workspace === "compare";
  const [swapping, setSwapping] = useState(false);
  const [placementOrigin, setPlacementOrigin] = useState<{
    draft: PlacementDraft;
    initial: Row;
    existing?: Row;
  } | null>(null);
  const studio = useTimetableStudio({
    planId,
    version: initialVersion,
    diagnosticsEnabled: mode === "review",
  });
  const {
    data,
    version,
    planning,
    workflows,
    can,
    refresh,
    editingVersion,
    setEditingVersion,
    weekend,
    setWeekend,
    setWeekId,
    setInspectedId,
    groupId,
    setGroupId,
    teacherId,
    setTeacherId,
    setAssignmentId,
    preferredTime,
    editor,
    setEditor,
    setMoving,
    workflowId,
    setWorkflowId,
    showChecks,
    writable,
    weeks,
    week,
    assignments,
    slots,
    context,
    name,
    label,
    groups,
    teachers,
    conflicts,
    remaining,
    excess,
    unset,
    publish,
  } = studio;
  if (data.loading) return <LoadingState layout="canvas">{t("studio.loading")}</LoadingState>;
  if (data.error) return <ErrorState error={data.error} onRetry={data.retry} />;
  const workflow = workflows.find((row) => row.id === workflowId);
  const cloneAction = workflows.find((row) => row.id === "clone");
  const canClone = !!cloneAction && can(cloneAction.permission);
  const versionActions: RowAction[] = [
    ...(writable
      ? [
          { label: t("commands.swap"), onClick: () => setSwapping(true) },
          { label: t("studio.versionSettings"), onClick: () => setEditingVersion(true) },
        ]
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
  const selectionFilters = (
    <div className="ui-stack gap-3">
      {versionControls}
      <Select
        searchable
        label={t("workspace.scope")}
        value={groupId}
        fieldWidth="standard"
        onValueChange={(value) => {
          setGroupId(value);
          setTeacherId("");
          setInspectedId("");
          setAssignmentId("");
          setMoving(null);
        }}
      >
        <option value="">{t("workspace.allGroups")}</option>
        {groups.map((id) => (
          <option key={id} value={id}>
            {name(id, "teaching_groups", t("studio.group"))}
          </option>
        ))}
      </Select>
    </div>
  );
  const viewFilters = (
    <div className="flex flex-wrap items-end gap-3">
      {weeks.length === 1 ? (
        <ValueText>{t("loads.week", { code: String(week?.code ?? "") })}</ValueText>
      ) : weeks.length <= 3 ? (
        <ChoiceGroup
          label={t("studio.week")}
          value={String(week?.id ?? "")}
          options={weeks.map((row) => ({ value: String(row.id), label: String(row.code) }))}
          onChange={(value) => {
            setWeekId(value);
            setMoving(null);
            setInspectedId("");
          }}
        />
      ) : (
        <Select
          label={t("studio.week")}
          fieldWidth="short"
          value={String(week?.id ?? "")}
          onValueChange={(value) => {
            setWeekId(value);
            setMoving(null);
          }}
        >
          {!weeks.length && (
            <option value="">{moduleI18n.t("timetable:copy.setUpTheCycleFirst")}</option>
          )}
          {weeks.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {String(row.code)}
              {row.name ? `, ${row.name}` : ""}
            </option>
          ))}
        </Select>
      )}
      {mode === "edit" && (
        <>
          <Select
            searchable
            label={t("studio.teacherFilter")}
            fieldWidth="short"
            value={teacherId}
            onValueChange={(value) => {
              setTeacherId(value);
              setInspectedId("");
              setAssignmentId("");
              setMoving(null);
            }}
          >
            <option value="">{moduleI18n.t("timetable:copy.allTeachers")}</option>
            {teachers.map((id) => (
              <option key={id} value={id}>
                {name(id, "users", moduleI18n.t("timetable:copy.teacher2"))}
              </option>
            ))}
          </Select>
          <Checkbox
            label={t("studio.weekend")}
            checked={weekend}
            onChange={(event) => setWeekend(event.target.checked)}
          />

          <NavigationButton
            size="default"
            aria-label={t("studio.resetFilters")}
            onClick={() => {
              setGroupId("");
              setTeacherId("");
              setWeekend(false);
              setAssignmentId("");
              setMoving(null);
            }}
          >
            {t("studio.resetFilters")}
          </NavigationButton>
        </>
      )}
    </div>
  );
  const progress = (
    <BadgeGroup>
      {!writable && <Badge>{t("studio.readOnly")}</Badge>}
      {teacherId && <Badge kind="person">{name(teacherId, "users", t("studio.teacher"))}</Badge>}
      <ValueText>{t("workspace.scopeHours", { count: remaining })}</ValueText>
      {!!excess && <ValueText tone="warning">{t("studio.excess", { count: excess })}</ValueText>}
      {!!unset && <ValueText tone="warning">{t("studio.unset", { count: unset })}</ValueText>}
      {!!conflicts.length && (
        <ValueText tone="warning">{t("studio.findings", { count: conflicts.length })}</ValueText>
      )}
    </BadgeGroup>
  );
  return (
    <section className="planner-editor" data-workspace={mode === "edit" ? workspace : "review"}>
      {planning.errors.length > 0 && (
        <ErrorState
          title={moduleI18n.t("timetable:copy.somePlanningDataCouldNotBeLoaded")}
          message={moduleI18n.t("timetable:copy.groupOrRoomChecksAreIncomplete")}
          onRetry={planning.retry}
        />
      )}
      {!planning.loading && !planning.membershipAvailable && (
        <Panel as="div">
          <p className="text-xs text-(--color-warning)">
            {moduleI18n.t("timetable:copy.studentOverlapsBetweenGroups")}{" "}
            {planning.loading
              ? moduleI18n.t("timetable:copy.areLoading")
              : moduleI18n.t("timetable:copy.areUnverifiedBecauseGroupMembershipIsUnavailable")}
            {moduleI18n.t("timetable:copy.teachersIdenticalGroupsAndOccupiedRoomsAre")}
          </p>
        </Panel>
      )}
      {(mode === "review" || showChecks) && (
        <PublicationChecks
          context={mode === "review" ? versionControls : undefined}
          actions={
            mode === "review" ? (
              <div className="form-actions">
                {onEdit && (
                  <Button variant="secondary" onClick={onEdit}>
                    {t("studio.backToTimetable")}
                  </Button>
                )}
                {writable && can("timetable.publish") && (
                  <Button
                    isLoading={studio.diagnostics.isFetching}
                    disabled={!studio.publicationReady}
                    onClick={publish}
                  >
                    {t("studio.publish")}
                  </Button>
                )}
              </div>
            ) : undefined
          }
          onPrepare={onPrepare}
          model={studio}
          onLocate={onEdit}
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
            <Button variant="secondary" onClick={() => onPrepare(!week ? "cycle" : "setup")}>
              {moduleI18n.t("timetable:copy.complete")}
              {!week ? "cyklus" : moduleI18n.t("timetable:copy.bellSchedule")}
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
        <div className="planner-assembly">
          <div className="planner-workbench">
            {writable ? (
              <TeachingBacklog
                model={studio}
                footer={
                  <>
                    {viewFilters}
                    <TimetableGuide />
                  </>
                }
                toolbar={
                  <>
                    {selectionFilters}
                    {progress}
                  </>
                }
              />
            ) : (
              <Panel className="ui-stack">
                {selectionFilters}
                {progress}
                {viewFilters}
                <TimetableGuide />
              </Panel>
            )}
            <div className="planner-canvas-pane">
              <TimetableCanvas
                footer={<PlacementTools model={studio} />}
                model={studio}
                actions={
                  <div className="flex flex-wrap gap-2">
                    <PlanningLunch
                      model={studio}
                      onRules={onPrepare ? () => onPrepare("preferences") : undefined}
                    />
                    <NavigationButton
                      size="default"
                      aria-label={t(
                        canvasFocus === "true"
                          ? "studio.restoreWorkspace"
                          : "studio.expandWorkspace",
                      )}
                      title={t(
                        canvasFocus === "true"
                          ? "studio.restoreWorkspace"
                          : "studio.expandWorkspace",
                      )}
                      aria-pressed={canvasFocus === "true"}
                      onClick={() => setCanvasFocus(canvasFocus === "true" ? "" : "true")}
                    >
                      {canvasFocus === "true" ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                    </NavigationButton>
                    {!writable && canClone && cloneAction && (
                      <Button onClick={() => setWorkflowId("clone")}>{cloneAction.title}</Button>
                    )}
                    {versionActions[0] && (
                      <RowActions
                        label={t("studio.versionActions")}
                        primary={versionActions[0]}
                        actions={versionActions.slice(1)}
                      />
                    )}
                    {onReview && (
                      <Button variant="secondary" onClick={onReview}>
                        {t("studio.review")}
                      </Button>
                    )}
                  </div>
                }
              />
            </div>
          </div>
        </div>
      )}
      {comparing && (
        <VersionComparison
          embedded
          versionId={String(version.id)}
          onClose={() => setWorkspace("manual")}
        />
      )}

      <PlacementInspector model={studio} />
      {editor && (
        <PlacementDialog
          key={`${editor.existing?.id}:${editor.initial.day_of_week}:${editor.initial.time_slot_id}`}
          initial={editor.initial}
          existing={editor.existing}
          assignments={assignments}
          entries={editor.entries}
          blockMembers={planning.rows("teaching_block_members")}
          context={context}
          roomsAvailable={planning.available("rooms")}
          label={label}
          preferredTime={preferredTime}
          onClose={() => setEditor(null)}
          onSave={async (values, rows) => {
            const draft = studio.reviewRows(rows, [], editor.revision, editor.entries);
            setPlacementOrigin({ draft, initial: values, existing: editor.existing });
            studio.setRoomId(String(values.room_id ?? ""));
            setAssignmentId(String(values.teaching_assignment_id));
            setEditor(null);
          }}
        />
      )}
      {studio.placementDraft && (
        <PlacementReview
          model={studio}
          initial={studio.placementDraft}
          onClose={() => {
            studio.setPlacementDraft(null);
            setPlacementOrigin(null);
          }}
          onBack={
            placementOrigin?.draft === studio.placementDraft
              ? () => {
                  studio.setPlacementDraft(null);
                  setEditor({
                    initial: placementOrigin.initial,
                    existing: placementOrigin.existing,
                  });
                  setPlacementOrigin(null);
                }
              : undefined
          }
          onSaved={() => {
            studio.setPlacementDraft(null);
            setPlacementOrigin(null);
            setMoving(null);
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
          context={studio}
          embedded
          versionId={String(version.id)}
          onClose={() => setWorkspace("manual")}
          onLocate={(id, week) => {
            setWorkspace("manual");
            setWeekId(week);
            setInspectedId(id);
            onEdit?.();
          }}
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
      {editingVersion && (
        <TimetableVersionDialog
          version={version}
          onClose={() => setEditingVersion(false)}
          onSave={async (body) => {
            const versions = studio.getResource("timetable_versions");
            if (!versions.parsePatch) return;
            await request("PATCH", resourcePath(versions, version), {
              body: versions.parsePatch(body),
            });
            await refresh();
            setEditingVersion(false);
          }}
        />
      )}
      {generating && (
        <TimetableGeneration
          embedded
          onCopy={() => {
            setWorkspace("manual");
            setWorkflowId("clone");
          }}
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
      {swapping && <PlacementSwap model={studio} onClose={() => setSwapping(false)} />}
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
        <WorkflowDialog
          workflow={workflow}
          row={version}
          onClose={() => setWorkflowId("")}
          onComplete={(result) => {
            if (workflowId === "clone" && result && typeof result === "object")
              onSelectVersion?.(result as Row);
          }}
        />
      )}
    </section>
  );
}
