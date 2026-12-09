import type { PublicationIssue } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Badge,
  BadgeGroup,
  Button,
  DateBadge,
  DetailHeader,
  DetailList,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useState } from "react";

import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { combineStudentFindings, isPreferenceFinding } from "../../analysis/findings";
import { publicationTitle } from "../publication";
import { PublicationFindings } from "./PublicationFindings";

type Model = ReturnType<typeof useTimetableStudio>;

export function PublicationChecks({
  model,
  onLocate,
  dismissible = true,
  onPrepare,
  actions,
  context,
}: {
  model: Model;
  onLocate?: () => void;
  dismissible?: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
  actions?: ReactNode;
  context?: ReactNode;
}) {
  const { t } = useTranslation("timetable"),
    { publication, diagnostics } = model;
  const [view, setView] = useState("");
  const published = model.version.status === "published";
  const errors = model.additionalDiagnostics.filter((issue) => issue.severity === "error");
  const notes = combineStudentFindings(
    model.additionalDiagnostics.filter((issue) => issue.severity !== "error"),
  );
  const warnings = notes.filter((issue) => !isPreferenceFinding(issue));
  const preferences = notes.filter(isPreferenceFinding);
  const [, setRule] = useQueryValue("rule");
  const openRule = (id: string) => setRule(id, { step: "preferences", workspace: "" });
  const locate = (id: string, week: string) => {
    if (week) model.setWeekId(week);
    model.setInspectedId(id);
    model.setShowChecks(false);
    onLocate?.();
  };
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
      else onLocate?.();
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
      locate(String(localEntry.id), context.cycle_week_id ?? "");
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
                : "prepare";
    onPrepare?.(step, step === "teaching" ? String(assignment?.id ?? "") : undefined);
  };
  const issueContext = {
    assignments: model.assignments,
    subject: model.subject,
    group: model.group,
    name: model.name,
    entries: model.entries,
  };
  const findings = published ? [] : (publication?.issues ?? []);
  const priorityFindings = findings.filter((issue) => issue.reason === "version_overlap");
  const remainingFindings = findings.filter((issue) => issue.reason !== "version_overlap");
  const blockerCount = findings.length + errors.length;
  const currentView =
    view ||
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
  const renderFinding = (issue: PublicationIssue) => {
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
    const external = issue.context.entry_ids?.some(
      (id) => !model.entries.some((row) => row.id === id),
    );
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
                <Badge kind="group">{model.group(assignment)}</Badge>
                <Badge kind="person">
                  {model.name(assignment.teacher_id, "users", t("studio.teacher"))}
                </Badge>
              </>
            )}
            {issue.context.first_date && <DateBadge value={issue.context.first_date} />}
            {issue.context.room_id && (
              <Badge kind="room">
                {model.name(issue.context.room_id, "rooms", t("copy.room"))}
              </Badge>
            )}
            {issue.context.cycle_week_id && (
              <Badge kind="week">
                {model.weeks.find((row) => row.id === issue.context.cycle_week_id)?.code}
              </Badge>
            )}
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
        {assignment && <p>{t(publicationTitle(issue.reason))}</p>}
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
                <BadgeGroup>
                  <Badge kind="group">{model.group(row)}</Badge>
                  <Badge kind="person">
                    {model.name(row.teacher_id, "users", t("studio.teacher"))}
                  </Badge>
                </BadgeGroup>
              </li>
            ))}
          </ul>
        )}
        {issue.reason === "version_overlap" && <p>{t("publication.overlapHint")}</p>}
      </RecordRow>
    );
  };
  return (
    <Panel id="publication-checks" tabIndex={-1} className="ui-stack">
      <PanelHeader
        title={t(
          published ? "review.publishedTitle" : dismissible ? "review.title" : "studio.reviewTitle",
        )}
        description={t(published ? "review.publishedDescription" : "review.description")}
        actions={
          <div className="page-actions">
            <NavigationButton
              size="default"
              aria-label={t("review.repeat")}
              disabled={diagnostics.isFetching}
              onClick={() => {
                if (model.canDiagnose) void model.check();
              }}
            >
              {t("review.repeat")}
            </NavigationButton>
            {dismissible && (
              <NavigationButton
                size="default"
                aria-label={t("review.close")}
                onClick={() => model.setShowChecks(false)}
              >
                {t("review.close")}
              </NavigationButton>
            )}
          </div>
        }
      />
      {context}
      {complete && !!priorityFindings.length && (
        <ul className="ui-plain-list">{priorityFindings.map(renderFinding)}</ul>
      )}
      <div role="status" className="ui-stack">
        {!published && (
          <DetailHeader
            title={t(
              !complete
                ? "publication.checksIncomplete"
                : published
                  ? "review.publishedTitle"
                  : model.publicationReady
                    ? "review.ready"
                    : "review.notReady",
            )}
          />
        )}
        <DetailList
          items={[
            {
              key: "blockers",
              label: t("review.requiredFixes"),
              value: complete ? blockerCount : "—",
            },
            {
              key: "warnings",
              label: t("review.needsReview"),
              value: complete ? warnings.length : "—",
            },
            {
              key: "preferences",
              label: t("priority.preferences"),
              value: complete ? preferences.length : "—",
            },
          ]}
        />
      </div>
      {!model.writable && !published && <p>{t("review.readOnly")}</p>}
      {model.canDiagnose &&
        (diagnostics.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : diagnostics.isError ? (
          <ErrorState error={diagnostics.error} onRetry={model.check} />
        ) : null)}
      {actions}
      {(!!warnings.length || !!preferences.length) && (
        <ViewSwitcher
          label={t("review.findings")}
          value={currentView}
          onChange={setView}
          items={[
            { id: "blockers", title: t("review.requiredFixCount", { count: blockerCount }) },
            { id: "warnings", title: t("review.needsReviewCount", { count: warnings.length }) },
            {
              id: "preferences",
              title: t("review.preferenceCount", { count: preferences.length }),
            },
          ]}
        />
      )}
      {currentView === "blockers" ? (
        <>
          {!!remainingFindings.length && (
            <PublicationFindings issues={remainingFindings} renderFinding={renderFinding} />
          )}
          {!!errors.length && (
            <PlanningIssues
              issues={errors}
              context={issueContext}
              onLocate={locate}
              onRule={openRule}
            />
          )}
          {complete && !blockerCount && (
            <p>
              {t(
                published
                  ? "review.noBlockingFindings"
                  : model.publicationReady
                    ? "workspace.readyToPublish"
                    : "review.notReady",
              )}
            </p>
          )}
        </>
      ) : (
        <PlanningIssues
          issues={currentView === "preferences" ? preferences : warnings}
          context={issueContext}
          onLocate={locate}
          onRule={openRule}
        />
      )}
      {(!model.planning.membershipAvailable || model.planning.errors.length > 0) && (
        <p>{t("review.partial")}</p>
      )}
    </Panel>
  );
}
