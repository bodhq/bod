import type { PublicationIssue } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  addDays,
  BackButton,
  Button,
  DateText,
  DetailSection,
  ErrorState,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  SupportingText,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import {
  CalendarRange,
  CircleAlert,
  CircleCheck,
  ClipboardCheck,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useState } from "react";

import { FindingGroups } from "../../analysis/components/FindingGroups";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { combineStudentFindings, isPreferenceFinding } from "../../analysis/findings";
import { PlacementTerms } from "../../editor/components/PlacementTerms";
import {
  publicationGroups,
  publicationTitle,
  type ReviewFinding,
  splitPublicationIssues,
} from "../publication";
import { ReplacePublishedButton } from "./ReplacePublishedDialog";

type Model = ReturnType<typeof useTimetableStudio>;

function preparationTarget({ context: { resource }, reason }: PublicationIssue) {
  if (
    resource === "teaching_assignment_weeks" ||
    resource === "teaching_assignments" ||
    reason === "assignments_missing"
  )
    return "teaching";
  if (resource.startsWith("teaching_plan_calendar") || reason.startsWith("calendar"))
    return "calendar";
  if (resource.startsWith("teaching_cycle") || reason === "cycle_incomplete") return "cycle";
  if (resource.startsWith("teaching_block")) return "blocks";
  if (resource === "group_divisions") return "groups";
  return "prepare";
}

export function PublicationChecks({
  model,
  onLocate,
  onEdit,
  dismissible = true,
  onPrepare,
}: {
  model: Model;
  onLocate: (id: string, week: string) => void;
  onEdit?: () => void;
  dismissible?: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
}) {
  const { t } = useTranslation("timetable"),
    { publication, diagnostics } = model;
  const [view, setView] = useState("");
  const published = model.version.status === "published";
  const archived = model.version.status === "archived";
  const historical = published || archived;
  const from = String(model.version.valid_from ?? "");
  const to = String(model.version.valid_to ?? "");
  const errors = model.additionalDiagnostics.filter((issue) => issue.severity === "error");
  const notes = combineStudentFindings(
    model.additionalDiagnostics.filter((issue) => issue.severity !== "error"),
  );
  const warnings = notes.filter((issue) => !isPreferenceFinding(issue));
  const preferences = notes.filter(isPreferenceFinding);
  const [, setRule] = useQueryValue("rule");
  const openRule = (id: string) => setRule(id, { step: "preferences", workspace: "" });
  const needsCopy = (issue: PublicationIssue) =>
    model.data.overview?.plan_editable === false &&
    issue.reason !== "workload_mismatch" &&
    [
      "teaching_assignments",
      "teaching_assignment_weeks",
      "teaching_blocks",
      "teaching_plans",
      "teaching_plan_calendar_weeks",
    ].includes(issue.context.resource);
  const openFinding = (issue: PublicationIssue) => {
    const context = issue.context;
    const assignment = model.assignments.find((row) =>
      context.teaching_assignment_ids?.includes(String(row.id)),
    );
    if (context.resource === "timetable_versions") {
      model.setEditingVersion(true);
      return;
    }
    if (issue.reason === "workload_mismatch" && assignment) {
      if (context.cycle_week_id) model.setWeekId(context.cycle_week_id);
      model.setGroupId(String(assignment.group_id));
      model.setTeacherId("");
      model.setAssignmentId(String(assignment.id));
      model.setMoving(null);
      model.setShowChecks(false);
      if (onPrepare) onPrepare("versions");
      else onEdit?.();
      return;
    }
    if (needsCopy(issue)) {
      model.setWorkflowId("clone");
      return;
    }
    if (
      onPrepare &&
      ["teaching_assignments", "teaching_assignment_weeks"].includes(context.resource)
    ) {
      onPrepare("teaching", String(assignment?.id ?? ""));
      return;
    }
    const localEntry = model.entries.find((row) => context.entry_ids?.includes(String(row.id)));
    if (localEntry) {
      onLocate(
        String(localEntry.id),
        String(localEntry.cycle_week_id ?? context.cycle_week_id ?? ""),
      );
      return;
    }
    const step = preparationTarget(issue);
    onPrepare?.(step, step === "teaching" ? String(assignment?.id ?? "") : undefined);
  };
  const issueContext = {
    assignments: model.assignments,
    subject: model.subject,
    group: model.group,
    name: model.name,
    entries: model.entries,
    terms: { slots: model.slots, weeks: model.weeks },
  };
  const findings = historical ? [] : (publication?.issues ?? []);
  const entryIds = new Set(model.entries.map((row) => String(row.id)));
  const {
    blockers: blockingFindings,
    overlap,
    conflicts,
  } = splitPublicationIssues(findings, entryIds);
  const blockerCount = findings.length + errors.length;
  const hasDiagnostics = blockerCount + warnings.length + preferences.length > 0;
  const categories = [
    {
      id: "blockers",
      icon: overlap ? CalendarRange : CircleAlert,
      count: blockerCount - conflicts.length,
      title: t(
        historical
          ? "review.errors"
          : overlap
            ? "publication.validityAndIssues"
            : "review.requiredFixes",
      ),
    },
    {
      id: "conflicts",
      icon: CircleAlert,
      count: conflicts.length,
      title: t("publication.externalConflicts"),
    },
    {
      id: "warnings",
      icon: ClipboardCheck,
      count: warnings.length,
      title: t("review.needsReview"),
    },
    {
      id: "preferences",
      icon: SlidersHorizontal,
      count: preferences.length,
      title: t("priority.preferences"),
    },
  ].filter((item) => item.count > 0);
  const currentView =
    categories.find((item) => item.id === view)?.id ?? categories[0]?.id ?? "blockers";
  const complete =
    diagnostics.isSuccess &&
    !diagnostics.isFetching &&
    diagnostics.data.revision === model.data.overview?.revision;
  const validityIssues = findings.filter(
    (issue) => issue.reason === "validity_start" || issue.reason === "validity_end",
  );
  const needsPeriod =
    model.version.status === "draft" &&
    (!model.version.valid_from || (complete && validityIssues.length > 0));
  const renderFinding = (issue: PublicationIssue, grouped: boolean) => {
    const assignment = model.assignments.find((row) =>
      issue.context.teaching_assignment_ids?.includes(String(row.id)),
    );
    const related = model.assignments.filter(
      (row) =>
        row.id !== assignment?.id &&
        issue.context.teaching_assignment_ids?.includes(String(row.id)),
    );
    const localEntry = model.entries.find((row) =>
      issue.context.entry_ids?.includes(String(row.id)),
    );
    const cycleWeek = model.weeks.find((row) => row.id === issue.context.cycle_week_id);
    const target = preparationTarget(issue);
    const external = issue.context.entry_ids?.some((id) => !entryIds.has(id));
    const workload =
      assignment && issue.context.cycle_week_id
        ? model.data.workloads.find(
            (row) =>
              row.teaching_assignment_id === assignment.id &&
              row.cycle_week_id === issue.context.cycle_week_id,
          )
        : undefined;
    return (
      <RecordRow
        key={JSON.stringify(issue)}
        title={assignment ? model.subject(assignment) : t(publicationTitle(issue.reason))}
        metadata={
          <>
            {assignment && (
              <>
                <ValueText kind="group">{model.group(assignment)}</ValueText>
                <ValueText kind="person">
                  {model.name(assignment.teacher_id, "users", t("studio.teacher"))}
                </ValueText>
              </>
            )}
            {issue.context.first_date && <DateText value={issue.context.first_date} />}
            {issue.context.room_id && (
              <ValueText kind="room">
                {model.name(issue.context.room_id, "rooms", t("copy.room"))}
              </ValueText>
            )}
            {cycleWeek && <ValueText kind="week">{cycleWeek.code}</ValueText>}
          </>
        }
        actions={
          (localEntry || onPrepare || issue.context.resource === "timetable_versions") && (
            <Button variant="secondary" onClick={() => openFinding(issue)}>
              {t(
                needsCopy(issue)
                  ? "copy.createAnEditableCopy"
                  : issue.reason === "workload_mismatch"
                    ? "studio.manual"
                    : issue.context.resource === "timetable_versions"
                      ? "studio.versionSettings"
                      : localEntry && target !== "teaching"
                        ? "review.openLesson"
                        : target === "prepare"
                          ? "analysis.prepare"
                          : `planner.step.${target}`,
              )}
            </Button>
          )
        }
      >
        {assignment && !grouped && <p>{t(publicationTitle(issue.reason))}</p>}
        {localEntry && <PlacementTerms model={model} rows={[localEntry]} />}
        {(issue.context.occurrences ?? 0) > 1 && (
          <p>{t("review.repeatedFinding", { count: issue.context.occurrences ?? 1 })}</p>
        )}
        {issue.reason === "workload_mismatch" && workload?.required_periods != null && (
          <p>
            {t("studio.placed", {
              placed: workload.scheduled_periods,
              required: workload.required_periods,
            })}
          </p>
        )}
        {external && <p>{t("review.externalLesson")}</p>}
        {!!related.length && (
          <ul className="ui-stack">
            {related.map((row) => (
              <li key={String(row.id)}>
                <p>{t("publication.relatedTeaching", { subject: model.subject(row) })}</p>
                <ValueGroup>
                  <ValueText kind="group">{model.group(row)}</ValueText>
                  <ValueText kind="person">
                    {model.name(row.teacher_id, "users", t("studio.teacher"))}
                  </ValueText>
                </ValueGroup>
              </li>
            ))}
          </ul>
        )}
      </RecordRow>
    );
  };
  const renderFindings = (rows: ReviewFinding[], grouped: boolean) => {
    const publication = rows.flatMap((row) => (row.source === "publication" ? [row.issue] : []));
    const diagnostic = rows.flatMap((row) => (row.source === "diagnostic" ? [row.issue] : []));
    return (
      <>
        {!!publication.length && (
          <ul className="ui-plain-list">
            {publication.map((issue) => renderFinding(issue, grouped))}
          </ul>
        )}
        {!!diagnostic.length && (
          <PlanningIssues
            issues={diagnostic}
            grouped={false}
            inGroup={grouped}
            context={issueContext}
            onLocate={onLocate}
            onRule={openRule}
          />
        )}
      </>
    );
  };
  const needsReview = !historical && complete && model.publicationReady && warnings.length > 0;
  const status = needsPeriod
    ? "publication.periodFirst"
    : published
      ? "review.publishedTitle"
      : archived
        ? "review.archivedTitle"
        : diagnostics.isFetching
          ? "review.checking"
          : !complete
            ? "publication.checksIncomplete"
            : overlap
              ? "publication.chooseValidity"
              : needsReview
                ? "review.assessBeforePublishing"
                : model.publicationReady
                  ? "review.ready"
                  : blockerCount
                    ? "review.notReady"
                    : "publication.checksIncomplete";
  const StatusIcon =
    archived || needsPeriod
      ? CalendarRange
      : diagnostics.isFetching
        ? RefreshCw
        : complete && overlap
          ? CalendarRange
          : published || (complete && model.publicationReady && !needsReview)
            ? CircleCheck
            : CircleAlert;
  const counted = (label: string, count: number) => t("review.categoryCount", { label, count });
  const visibleGroups =
    currentView === "blockers"
      ? publicationGroups(blockingFindings, errors)
      : currentView === "conflicts"
        ? publicationGroups(conflicts)
        : publicationGroups([], currentView === "warnings" ? warnings : preferences);
  const hasFindings = visibleGroups.length > 0;
  return (
    <Panel id="publication-checks" tabIndex={-1} className="ui-stack">
      <PanelHeader
        variant={dismissible ? "section" : "page"}
        title={<span role="status">{t(status)}</span>}
        icon={<StatusIcon size={19} />}
        description={
          needsPeriod ? (
            t("publication.periodHint")
          ) : historical && from ? (
            <>
              {t("version.from")} <DateText value={from} />
              {to && (
                <>
                  {" – "}
                  {t("version.to")} <DateText value={addDays(to, -1)} />
                </>
              )}
            </>
          ) : complete && overlap ? (
            t(
              model.can("timetable.publish")
                ? "publication.overlapHint"
                : "publication.overlapHandoff",
            )
          ) : complete && !historical && !hasDiagnostics && model.publicationReady ? (
            t("review.clear")
          ) : undefined
        }
        actions={
          <>
            {published && from && model.can("timetable.read") && (
              <NavigationLink href={`/app/timetable?view=schedule&den=${encodeURIComponent(from)}`}>
                {t("review.openWeek")}
              </NavigationLink>
            )}
            {!dismissible && onEdit && (
              <BackButton iconOnly label={t("studio.backToTimetable")} onClick={onEdit} />
            )}
            {needsPeriod && model.writable && (
              <Button onClick={() => model.setEditingVersion(true)}>
                {t("publication.setPeriod")}
              </Button>
            )}
            {!needsPeriod &&
              !dismissible &&
              !overlap &&
              complete &&
              model.publicationReady &&
              model.writable &&
              model.can("timetable.publish") && (
                <Button onClick={model.publish}>{t("studio.publish")}</Button>
              )}
            {!needsPeriod && complete && overlap && model.writable && (
              <Button variant="secondary" onClick={() => model.setEditingVersion(true)}>
                {t("studio.versionSettings")}
              </Button>
            )}
            {!needsPeriod &&
              model.can("timetable.publish") &&
              model.writable &&
              model.data.overview &&
              complete &&
              overlap && <ReplacePublishedButton overview={model.data.overview} />}
            <NavigationButton
              size="icon"
              title={t("review.repeat")}
              aria-label={t("review.repeat")}
              disabled={!model.canDiagnose || diagnostics.isFetching}
              onClick={() => {
                if (model.canDiagnose) {
                  setView("");
                  void model.check();
                }
              }}
            >
              <RefreshCw size={18} aria-hidden="true" />
            </NavigationButton>
            {dismissible && (
              <NavigationButton
                size="icon"
                title={t("review.close")}
                aria-label={t("review.close")}
                onClick={() => model.setShowChecks(false)}
              >
                <X size={18} aria-hidden="true" />
              </NavigationButton>
            )}
          </>
        }
      />
      {!dismissible && !historical && from && !needsPeriod && (
        <Panel surface="card" stack="compact">
          <ValueGroup>
            <ValueText emphasis>{rowLabel(model.version)}</ValueText>
            <ValueText kind="date">
              <DateText value={from} />
              {" – "}
              {to ? <DateText value={addDays(to, -1)} /> : t("publication.schoolYearEnd")}
            </ValueText>
          </ValueGroup>
          <ValueText>
            {t("review.volume", {
              assignments: model.assignments.length,
              entries: model.entries.length,
            })}
          </ValueText>
          {complete && model.publicationReady && !model.can("timetable.publish") && (
            <ValueText kind="locked">{t("review.handoff")}</ValueText>
          )}
          {complete && !model.publicationReady && !hasDiagnostics && model.writable && (
            <ValueText tone="warning">{t("review.recheckInputs")}</ValueText>
          )}
        </Panel>
      )}
      {!model.writable && !published && <p>{t("review.readOnly")}</p>}
      {model.canDiagnose &&
        (diagnostics.isFetching ? (
          <LoadingState layout="inline">{t("review.checking")}</LoadingState>
        ) : diagnostics.isError ? (
          <ErrorState error={diagnostics.error} onRetry={model.check} />
        ) : null)}
      {complete && needsPeriod && (
        <>
          {validityIssues.map((issue) => (
            <p key={issue.reason}>{t(publicationTitle(issue.reason))}</p>
          ))}
          {(findings.length > validityIssues.length || model.additionalDiagnostics.length > 0) && (
            <DetailSection title={t("publication.provisional")}>
              <SupportingText>{t("publication.provisionalHint")}</SupportingText>
              <FindingGroups
                groups={publicationGroups(
                  findings.filter((issue) => !validityIssues.includes(issue)),
                  model.additionalDiagnostics,
                ).map(({ reason, findings }) => ({
                  key: reason,
                  title: t(publicationTitle(reason)),
                  findings,
                }))}
                renderPage={(rows, group) => renderFindings(rows, !!group)}
              />
            </DetailSection>
          )}
        </>
      )}
      {complete && !needsPeriod && hasDiagnostics && (
        <>
          {categories.length > 1 ? (
            <div className="timetable-navigation">
              <ViewSwitcher
                label={t("review.findings")}
                value={currentView}
                onChange={setView}
                items={categories.map(({ id, icon, title, count }) => ({
                  id,
                  icon,
                  title: counted(title, count),
                }))}
              />
            </div>
          ) : (
            categories[0] && (
              <PanelHeader level="h3" title={counted(categories[0].title, categories[0].count)} />
            )
          )}
          {overlap && currentView === "blockers" && (
            <p>{t(hasFindings ? "publication.additionalIssues" : "publication.onlyOverlap")}</p>
          )}
          {hasFindings && (historical || currentView !== "blockers") && (
            <p>
              {t(
                historical
                  ? "review.historicalFindings"
                  : currentView === "conflicts"
                    ? "publication.externalConflictsHint"
                    : currentView === "warnings"
                      ? "review.warningsHint"
                      : "review.preferencesHint",
              )}
            </p>
          )}
          <FindingGroups
            key={currentView}
            groups={visibleGroups.map(({ reason, findings }) => ({
              key: reason,
              title: t(publicationTitle(reason)),
              findings,
            }))}
            renderPage={(rows, group) => renderFindings(rows, !!group)}
          />
        </>
      )}
      {(!model.planning.membershipAvailable || model.planning.errors.length > 0) && (
        <p>{t(historical ? "review.limited" : "review.partial")}</p>
      )}
    </Panel>
  );
}
