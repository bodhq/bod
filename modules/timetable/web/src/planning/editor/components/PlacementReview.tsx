import type { AssignmentWeekPlacement } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  DisclosureSummary,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  Stack,
  SupportingText,
  useTranslation,
  useWorkspaceRefresh,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import {
  isPlanningAccessDenied,
  PlanningAccessDenied,
} from "../../../workspace/components/PlanningAccessDenied";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { previewExpired, usePreviewExpiry } from "../../../workspace/hooks/usePreviewExpiry";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import {
  combineStudentFindings,
  findingTitleKey,
  isPreferenceFinding,
} from "../../analysis/findings";
import { placementApi } from "../api";
import { canComparePreferences } from "../model";
import { matchesPlacementPreview, placementChanges } from "../placements";
import { PlacementConflict } from "./PlacementConflict";
import { PlacementRoomSelect } from "./PlacementRoomSelect";
import { PlacementSummary } from "./PlacementSummary";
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
      if (previewExpired(result)) throw new Error(t("commands.expired"));
      return command(`apply:${result.id}`, result.revision, {}, async (body) => {
        const saved = await placementApi.applyPreview({ path: { preview_id: result.id }, body });
        if (
          saved.command_id !== body.command_id ||
          saved.operation_id !== result.id ||
          saved.timetable_version_id !== result.timetable_version_id
        )
          throw new Error(t("commands.changed"));
        return saved;
      });
    },
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  const checking = preview.isPending || (preview.isIdle && draft === initial.replacements);
  const busy = checking || apply.isPending;
  const expired = usePreviewExpiry(preview.data);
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
  const affectedStudents = new Set(blocking.flatMap((issue) => issue.student_ids ?? [])).size;
  const needsPreview = !preview.data || expired;
  const allowed = preview.data?.can_apply && !blocking.length;
  const blocked = !needsPreview && (!allowed || !changes.length);
  const revise = blocked ? onBack : undefined;
  const backLabel = swapCount ? "swap.another" : "review.editPlacement";
  const warnings = combineStudentFindings(
    preview.data?.issues.filter(
      (issue) => issue.severity !== "error" && !isPreferenceFinding(issue),
    ) ?? [],
  );
  const preferences = preview.data?.issues.filter(isPreferenceFinding) ?? [];

  const comparable =
    allowed &&
    !expired &&
    canComparePreferences(changes, model.assignments, model.weeks, model.data.workloads);
  const changedIds = new Set(
    changes.map((change) => change.after?.id ?? change.after?.entry_id).filter(Boolean),
  );
  const touchesPlacement = (issue: (typeof preferences)[number]) =>
    issue.entry_ids?.some((id) => changedIds.has(id));
  const affected = preferences.filter(touchesPlacement);
  const otherPreferences = preferences.filter((issue) => !touchesPlacement(issue));
  const preferenceReasons = Array.from(
    new Set(
      affected.map((issue) => {
        if (issue.code === "late_end" && issue.actual_end && issue.preferred_end) {
          const actual = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
            timeZone: issue.timezone ?? "UTC",
          }).format(new Date(issue.actual_end));
          return t("review.endsLater", {
            actual,
            preferred: issue.preferred_end.slice(0, 5),
          });
        }
        return t(findingTitleKey(issue));
      }),
    ),
  );
  const penaltyDelta = preview.data
    ? preview.data.soft_penalty_after - preview.data.soft_penalty_before
    : 0;
  const issueContext = {
    ...model,
    entries: [...model.entries, ...(preview.data?.before ?? []), ...(preview.data?.after ?? [])],
  };
  const conflict = apply.error ?? preview.error;
  if (isPlanningAccessDenied(conflict)) return <PlanningAccessDenied onClose={onClose} />;
  const mismatched =
    preview.data &&
    (preview.data.timetable_version_id !== model.version.id ||
      preview.data.revision !== initial.revision ||
      model.data.overview?.revision !== initial.revision ||
      !matchesPlacementPreview(preview.data, model.entries, draft));
  if (mismatched || (conflict && "reason" in conflict && conflict.reason === "stale_revision"))
    return <PlacementConflict model={model} revision={initial.revision} onClose={onClose} />;
  return (
    <Dialog
      dismissOnBackdrop={false}
      initialFocus="title"
      open
      title={t(swapCount ? "swap.review" : "commands.previewTitle")}
      description={
        swapCount
          ? t(swapCount > 2 ? "placement.linkedSwap" : "commands.swapHint", { count: swapCount })
          : undefined
      }
      onClose={onClose}
      busy={apply.isPending}
      size="standard"
    >
      <Stack>
        {checking ? (
          <LoadingState layout="list">{t("review.checking")}</LoadingState>
        ) : preview.isError ? (
          <ErrorState error={preview.error} />
        ) : preview.data ? (
          <>
            <div className="ui-stack" data-spacing="related" role="status">
              <ValueGroup>
                <Badge
                  kind="status"
                  tone={expired || !changes.length ? "warning" : allowed ? "success" : "danger"}
                >
                  {t(
                    expired
                      ? "commands.expired"
                      : !changes.length
                        ? "commands.emptyPreview"
                        : allowed
                          ? "review.readyToApply"
                          : "review.blocked",
                  )}
                </Badge>
                {changes.length > 1 && (
                  <ValueText>{t("review.changeCount", { count: changes.length })}</ValueText>
                )}
              </ValueGroup>
              {comparable && penaltyDelta !== 0 && (
                <ValueText tone={penaltyDelta > 0 ? "warning" : "success"}>
                  {t(penaltyDelta > 0 ? "review.worseFit" : "review.betterFit")}
                </ValueText>
              )}
            </div>
            {!!blocking.length && (
              <DetailSection
                title={
                  affectedStudents
                    ? t("review.affectedStudents", { count: affectedStudents })
                    : t("review.conflictDetails")
                }
              >
                <PlanningIssues issues={blocking} context={issueContext} />
              </DetailSection>
            )}
            {!!changes.length && (
              <ul className="ui-stack" aria-label={t("review.changes")}>
                {changes.map((change) => (
                  <PlacementSummary key={JSON.stringify(change)} change={change} model={model} />
                ))}
              </ul>
            )}
            {!!affected.length && (
              <DetailSection title={t("review.placementPreferences")}>
                {preferenceReasons.map((reason) => (
                  <ValueText key={reason} tone="warning">
                    {reason}
                  </ValueText>
                ))}
                <details>
                  <DisclosureSummary>{t("review.preferenceDetails")}</DisclosureSummary>
                  <PlanningIssues issues={affected} context={issueContext} explain={false} />
                </details>
              </DetailSection>
            )}
            {(!!warnings.length || !!preview.data.unsupported_rules.length) && (
              <DetailSection title={t("review.alsoCheck")}>
                {[...new Set(warnings.map((issue) => t(findingTitleKey(issue))))].map((title) => (
                  <ValueText key={title} tone="warning">
                    {title}
                  </ValueText>
                ))}
                {!!preview.data.unsupported_rules.length && (
                  <SupportingText>
                    {t("review.uncheckedCount", { count: preview.data.unsupported_rules.length })}
                  </SupportingText>
                )}
              </DetailSection>
            )}
            <details>
              <DisclosureSummary>{t("review.fullImpact")}</DisclosureSummary>
              <Stack>
                {!!warnings.length && <PlanningIssues issues={warnings} context={issueContext} />}
                {!!preview.data.unsupported_rules.length && (
                  <PlanningRules unsupported={preview.data.unsupported_rules} />
                )}
                {!!otherPreferences.length && (
                  <DetailSection title={t("review.preferenceScope")}>
                    <SupportingText>{t("review.preferenceScopeHint")}</SupportingText>
                    <PlanningIssues issues={otherPreferences} context={issueContext} />
                  </DetailSection>
                )}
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
                {comparable && (
                  <p>
                    {t("commands.penalty", {
                      before: number(preview.data.soft_penalty_before),
                      after: number(preview.data.soft_penalty_after),
                    })}
                  </p>
                )}
                <ul className="ui-plain-list">
                  {draft.map((scope) => (
                    <RecordRow
                      key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                      title={model.label(
                        model.assignments.find((row) => row.id === scope.teaching_assignment_id) ??
                          {},
                      )}
                      metadata={
                        <ValueText kind="week">
                          {model.weeks.find((row) => row.id === scope.cycle_week_id)?.code}
                        </ValueText>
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
              </Stack>
            </details>
          </>
        ) : null}
        {(!onBack || !!swapCount) && (
          <DetailSection title={t("studio.editLesson")}>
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
                            <Stack>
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
                            </Stack>
                          )}
                        </details>
                      );
                    })}
                  </div>
                );
              })}
            </fieldset>
          </DetailSection>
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
      </Stack>
    </Dialog>
  );
}
