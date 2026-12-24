import type { PublicationIssue } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  addDays,
  Button,
  DateText,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  RecordRow,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import {
  ArrowLeft,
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
    const step =
      context.resource === "teaching_assignment_weeks" ||
      context.resource === "teaching_assignments"
        ? "teaching"
        : context.resource.startsWith("teaching_plan_calendar") ||
            issue.reason.startsWith("calendar")
          ? "calendar"
          : context.resource.startsWith("teaching_cycle") || issue.reason === "cycle_incomplete"
            ? "cycle"
            : context.resource.startsWith("teaching_block")
              ? "blocks"
              : context.resource === "group_divisions"
                ? "groups"
                : "cycle";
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
  const currentView =
    (view === "conflicts" && !conflicts.length ? "blockers" : view) ||
    (blockerCount
      ? "blockers"
      : warnings.length
        ? "warnings"
        : preferences.length
          ? "preferences"
          : "blockers");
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
                      : localEntry
                        ? "review.openLesson"
                        : "analysis.prepare",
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
                  : "review.notReady";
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
        actionLayout="inline"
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
              <NavigationButton
                title={t("studio.backToTimetable")}
                aria-label={t("studio.backToTimetable")}
                size="icon"
                onClick={onEdit}
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </NavigationButton>
            )}
            {needsPeriod && model.writable && (
              <Button onClick={() => model.setEditingVersion(true)}>
                {t("publication.setPeriod")}
              </Button>
            )}
            {!needsPeriod &&
              !dismissible &&
              !overlap &&
              model.writable &&
              model.can("timetable.publish") && (
                <Button disabled={!complete || !model.publicationReady} onClick={model.publish}>
                  {t("studio.publish")}
                </Button>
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
                if (model.canDiagnose) void model.check();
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
            <details>
              <DisclosureSummary>{t("publication.provisional")}</DisclosureSummary>
              <p>{t("publication.provisionalHint")}</p>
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
            </details>
          )}
        </>
      )}
      {complete && !needsPeriod && (!historical || hasDiagnostics) && (
        <>
          <ViewSwitcher
            label={t("review.findings")}
            value={currentView}
            onChange={setView}
            items={[
              {
                id: "blockers",
                icon: overlap ? CalendarRange : CircleAlert,
                title: counted(
                  t(
                    historical
                      ? "review.errors"
                      : overlap
                        ? "publication.validityAndIssues"
                        : "review.requiredFixes",
                  ),
                  blockerCount - conflicts.length,
                ),
              },
              ...(conflicts.length
                ? [
                    {
                      id: "conflicts",
                      icon: CircleAlert,
                      title: counted(t("publication.externalConflicts"), conflicts.length),
                    },
                  ]
                : []),
              {
                id: "warnings",
                icon: ClipboardCheck,
                title: counted(t("review.needsReview"), warnings.length),
              },
              {
                id: "preferences",
                icon: SlidersHorizontal,
                title: counted(t("priority.preferences"), preferences.length),
              },
            ]}
          />
          {overlap && currentView === "blockers" && (
            <p>{t(hasFindings ? "publication.additionalIssues" : "publication.onlyOverlap")}</p>
          )}
          {hasFindings && !(overlap && currentView === "blockers") && (
            <p>
              {t(
                historical
                  ? "review.historicalFindings"
                  : currentView === "conflicts"
                    ? "publication.externalConflictsHint"
                    : currentView === "blockers"
                      ? "review.blockersHint"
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
          {!hasFindings && !(overlap && currentView === "blockers") && (
            <p>
              {t(
                currentView === "blockers"
                  ? "review.noBlockingFindings"
                  : currentView === "warnings"
                    ? "review.noWarnings"
                    : "review.noPreferences",
              )}
            </p>
          )}
        </>
      )}
      {(!model.planning.membershipAvailable || model.planning.errors.length > 0) && (
        <p>{t(historical ? "review.limited" : "review.partial")}</p>
      )}
    </Panel>
  );
}
