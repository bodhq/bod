import type { AssignmentWeekPlacement } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  DateText,
  DetailHeader,
  DetailList,
  Dialog,
  DisclosureSummary,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  useTranslation,
  useWorkspaceRefresh,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import {
  isPlanningAccessDenied,
  PlanningAccessDenied,
} from "../../../workspace/components/PlanningAccessDenied";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import {
  combineStudentFindings,
  findingTitleKey,
  isPreferenceFinding,
} from "../../analysis/findings";
import { placementApi } from "../api";
import { placementChanges } from "../placements";
import { PlacementConflict } from "./PlacementConflict";
import { PlacementRoomSelect } from "./PlacementRoomSelect";
import { PlacementTerms } from "./PlacementTerms";
import { PlacementTime } from "./PlacementTime";

type Model = ReturnType<typeof useTimetableStudio>;
export type PlacementDraft = { revision: string; replacements: AssignmentWeekPlacement[] };
export function PlacementReview({
  model,
  initial,
  onClose,
  onSaved,
  onBack,
  swapCount,
}: {
  model: Model;
  initial: PlacementDraft;
  onClose: () => void;
  onSaved: () => void;
  onBack?: () => void;
  swapCount?: number;
}) {
  const { t, i18n } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [draft, setDraft] = useState(initial.replacements);
  const [editingTerm, setEditingTerm] = useState<string>();
  const invoked = useRef(false);
  const preview = useMutation({
    mutationFn: () =>
      placementApi.preview({
        path: { version_id: String(model.version.id) },
        body: { expected_revision: initial.revision, replacements: draft, include_metrics: false },
      }),
  });
  useEffect(() => {
    if (!invoked.current) {
      invoked.current = true;
      preview.mutate();
    }
  }, [preview.mutate]);
  const apply = useMutation({
    mutationFn: async () => {
      const result = preview.data;
      if (!result?.can_apply || !placementChanges(result.before, result.after).length)
        throw new Error(t("commands.emptyPreview"));
      if (Date.parse(result.expires_at) <= Date.now()) throw new Error(t("commands.expired"));
      return command(`apply:${result.id}`, result.revision, {}, (body) =>
        placementApi.applyPreview({ path: { preview_id: result.id }, body }),
      );
    },
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  const checking = preview.isPending || (preview.isIdle && draft === initial.replacements);
  const busy = checking || apply.isPending;
  const [expiredId, setExpiredId] = useState<string>();
  const expired = !!preview.data && expiredId === preview.data.id;
  useEffect(() => {
    const result = preview.data;
    if (!result) return;
    const remaining = Date.parse(result.expires_at) - Date.now();
    const timer = window.setTimeout(() => setExpiredId(result.id), Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [preview.data]);
  const update = (
    scope: number,
    term: number,
    values: Partial<AssignmentWeekPlacement["terms"][number]>,
  ) => {
    setDraft((previous) =>
      previous.map((row, index) =>
        index === scope
          ? {
              ...row,
              terms: row.terms.map((item, k) => (k === term ? { ...item, ...values } : item)),
            }
          : row,
      ),
    );
    preview.reset();
    apply.reset();
  };
  const number = (value: number) =>
    new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(value);
  const changes = preview.data ? placementChanges(preview.data.before, preview.data.after) : [];
  const blocking = preview.data?.issues.filter((issue) => issue.severity === "error") ?? [];
  const reasons = [...new Set(blocking.map((issue) => t(findingTitleKey(issue))))];
  const affectedStudents = new Set(blocking.flatMap((issue) => issue.student_ids ?? [])).size;
  const needsPreview = !preview.data || expired;
  const blocked = !needsPreview && (!preview.data?.can_apply || !changes.length);
  const revise = blocked ? onBack : undefined;
  const backLabel = swapCount ? "swap.another" : "review.editPlacement";
  const warnings = combineStudentFindings(
    preview.data?.issues.filter(
      (issue) => issue.severity !== "error" && !isPreferenceFinding(issue),
    ) ?? [],
  );
  const preferences = preview.data?.issues.filter(isPreferenceFinding) ?? [];
  const [showPreferences, setShowPreferences] = useState(false);
  const penaltyDelta = preview.data
    ? preview.data.soft_penalty_after - preview.data.soft_penalty_before
    : 0;
  const issueContext = {
    ...model,
    entries: [...model.entries, ...(preview.data?.before ?? []), ...(preview.data?.after ?? [])],
  };
  const conflict = apply.error ?? preview.error;
  if (isPlanningAccessDenied(conflict)) return <PlanningAccessDenied onClose={onClose} />;
  if (conflict && "reason" in conflict && conflict.reason === "stale_revision")
    return <PlacementConflict model={model} revision={initial.revision} onClose={onClose} />;
  return (
    <Dialog
      open
      title={t(swapCount ? "swap.review" : "commands.previewTitle")}
      description={
        swapCount
          ? t(swapCount > 2 ? "placement.linkedSwap" : "commands.swapHint", { count: swapCount })
          : undefined
      }
      onClose={onClose}
      busy={apply.isPending}
      size="wide"
    >
      <div className="ui-stack">
        {checking ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : preview.isError ? (
          <ErrorState error={preview.error} />
        ) : preview.data ? (
          <>
            <div className="ui-stack gap-2" role="status">
              <DetailHeader
                title={t(
                  expired
                    ? "commands.expired"
                    : !changes.length
                      ? "commands.emptyPreview"
                      : preview.data.can_apply
                        ? "review.readyToApply"
                        : "review.blocked",
                )}
                status={
                  changes.length > 0 ? (
                    <ValueText>{t("review.changeCount", { count: changes.length })}</ValueText>
                  ) : undefined
                }
              />
              {reasons.map((reason) => (
                <ValueText key={reason} tone="danger">
                  {reason}
                </ValueText>
              ))}
              {!expired && preview.data.can_apply && changes.length > 0 && (
                <ValueText
                  tone={penaltyDelta > 0 ? "warning" : penaltyDelta < 0 ? "success" : "neutral"}
                >
                  {t(
                    penaltyDelta > 0
                      ? "review.worseFit"
                      : penaltyDelta < 0
                        ? "review.betterFit"
                        : "review.sameFit",
                  )}
                </ValueText>
              )}
            </div>
            {!!blocking.length && (
              <details>
                <DisclosureSummary>
                  {affectedStudents
                    ? t("review.affectedStudents", { count: affectedStudents })
                    : t("review.conflictDetails")}
                </DisclosureSummary>
                <PlanningIssues issues={blocking} context={issueContext} />
              </details>
            )}
            <ul className="ui-plain-list" aria-label={t("review.changes")}>
              {changes.map((change) => {
                const row = change.after ?? change.before ?? {};
                const assignment = model.assignments.find(
                  (item) => item.id === row.teaching_assignment_id,
                );
                return (
                  <RecordRow
                    key={JSON.stringify(change)}
                    title={assignment ? model.label(assignment) : t("commands.assignment")}
                    metadata={
                      <>
                        {change.kind !== "changed" && (
                          <Badge
                            kind="status"
                            tone={change.kind === "removed" ? "warning" : "info"}
                          >
                            {t(`review.change.${change.kind}`)}
                          </Badge>
                        )}
                        {assignment && (
                          <ValueText>
                            {model.name(assignment.teacher_id, "users", t("studio.teacher"))}
                          </ValueText>
                        )}
                        {model.weeks.length > 1 && (
                          <Badge kind="week">
                            {t("loads.week", {
                              code: String(
                                model.weeks.find((week) => week.id === row.cycle_week_id)?.code ??
                                  "?",
                              ),
                            })}
                          </Badge>
                        )}
                      </>
                    }
                  >
                    {change.before && change.after ? (
                      <DetailList
                        layout="columns"
                        items={[
                          {
                            key: "before",
                            label: t("commands.before"),
                            value: <PlacementTerms model={model} rows={[change.before]} />,
                          },
                          {
                            key: "after",
                            label: t("commands.after"),
                            value: <PlacementTerms model={model} rows={[change.after]} />,
                          },
                        ]}
                      />
                    ) : (
                      <PlacementTerms model={model} rows={[row]} />
                    )}
                  </RecordRow>
                );
              })}
            </ul>
            {!!warnings.length && (
              <details>
                <DisclosureSummary>
                  {t("review.warningCount", { count: warnings.length })}
                </DisclosureSummary>
                <PlanningIssues issues={warnings} context={issueContext} />
              </details>
            )}
            {!!preferences.length && (
              <details onToggle={(event) => setShowPreferences(event.currentTarget.open)}>
                <DisclosureSummary>{t("review.preferenceScope")}</DisclosureSummary>
                {showPreferences && (
                  <>
                    <p>{t("review.preferenceScopeHint")}</p>
                    <PlanningIssues issues={preferences} context={issueContext} />
                  </>
                )}
              </details>
            )}
            {!!preview.data.unsupported_rules.length && (
              <PlanningRules unsupported={preview.data.unsupported_rules} />
            )}
            <details>
              <DisclosureSummary>{t("review.fullImpact")}</DisclosureSummary>
              <div className="ui-stack">
                <DetailList
                  items={[
                    {
                      key: "expires",
                      label: t("commands.previewValidUntil"),
                      value: <DateText value={preview.data.expires_at} includeTime />,
                    },
                  ]}
                />
                <p>
                  {t("commands.people", {
                    teachers: preview.data.affected_teacher_ids.length,
                    students: preview.data.affected_student_ids.length,
                  })}
                </p>
                <p>
                  {t("commands.penalty", {
                    before: number(preview.data.soft_penalty_before),
                    after: number(preview.data.soft_penalty_after),
                  })}
                </p>
                <ul className="ui-plain-list">
                  {draft.map((scope) => (
                    <RecordRow
                      key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                      title={model.label(
                        model.assignments.find((row) => row.id === scope.teaching_assignment_id) ??
                          {},
                      )}
                      metadata={
                        <Badge kind="week">
                          {model.weeks.find((row) => row.id === scope.cycle_week_id)?.code}
                        </Badge>
                      }
                    >
                      <DetailList
                        items={[
                          {
                            key: "before",
                            label: t("commands.before"),
                            value: (
                              <PlacementTerms
                                model={model}
                                rows={preview.data.before.filter(
                                  (row) =>
                                    row.teaching_assignment_id === scope.teaching_assignment_id &&
                                    row.cycle_week_id === scope.cycle_week_id,
                                )}
                              />
                            ),
                          },
                          {
                            key: "after",
                            label: t("commands.after"),
                            value: (
                              <PlacementTerms
                                model={model}
                                rows={preview.data.after.filter(
                                  (row) =>
                                    row.teaching_assignment_id === scope.teaching_assignment_id &&
                                    row.cycle_week_id === scope.cycle_week_id,
                                )}
                              />
                            ),
                          },
                        ]}
                      />
                    </RecordRow>
                  ))}
                </ul>
              </div>
            </details>
          </>
        ) : null}
        {(!onBack || !!swapCount) && (
          <details>
            <DisclosureSummary>{t("studio.editLesson")}</DisclosureSummary>
            <fieldset disabled={busy} className="ui-stack">
              {draft.map((scope, index) => {
                const assignment = model.assignments.find(
                  (row) => row.id === scope.teaching_assignment_id,
                );
                return (
                  <div
                    className="ui-stack"
                    key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                  >
                    <p>{assignment ? model.label(assignment) : t("commands.assignment")}</p>
                    {scope.terms.map((term, k) => {
                      const key = term.entry_id ?? `${index}:${k}`;
                      const open = editingTerm === key;
                      return (
                        <details
                          key={key}
                          open={open}
                          onToggle={(event) => {
                            if (event.currentTarget.open) setEditingTerm(key);
                            else
                              setEditingTerm((previous) =>
                                previous === key ? undefined : previous,
                              );
                          }}
                        >
                          <DisclosureSummary>
                            <PlacementTerms model={model} rows={[term]} />
                          </DisclosureSummary>
                          {open && (
                            <div className="ui-stack">
                              <PlacementTime
                                day={String(term.day_of_week)}
                                slotId={term.time_slot_id}
                                slots={model.slots}
                                onDay={(value) => update(index, k, { day_of_week: Number(value) })}
                                onSlot={(value) => update(index, k, { time_slot_id: value })}
                              />
                              <PlacementRoomSelect
                                entry={{
                                  ...term,
                                  id: term.entry_id ?? "__review__",
                                  teaching_assignment_id: scope.teaching_assignment_id,
                                  cycle_week_id: scope.cycle_week_id,
                                  timetable_version_id: model.version.id,
                                }}
                                entries={[]}
                                assignments={model.assignments}
                                context={model.context}
                                available={model.planning.available("rooms")}
                                disabled={busy}
                                onChange={(value) => update(index, k, { room_id: value || null })}
                              />
                            </div>
                          )}
                        </details>
                      );
                    })}
                  </div>
                );
              })}
            </fieldset>
          </details>
        )}
        {apply.isError && <ErrorState error={apply.error} />}
        <FormActions
          key={needsPreview ? "preview" : blocked ? "revise" : "apply"}
          onCancel={onClose}
          pending={apply.isPending}
          onBack={revise ? undefined : onBack}
          backLabel={t(backLabel)}
          disabled={busy || (blocked && !revise)}
          onSubmit={() => {
            if (revise) return revise();
            if (needsPreview) {
              apply.reset();
              preview.mutate();
            } else apply.mutate();
          }}
          submitLabel={t(
            checking
              ? "review.checking"
              : revise
                ? backLabel
                : needsPreview
                  ? "commands.preview"
                  : swapCount
                    ? "swap.confirm"
                    : "commands.apply",
          )}
        />
      </div>
    </Dialog>
  );
}
