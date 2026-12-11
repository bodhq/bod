import type { AssignmentWeekPlacement } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  Button,
  DateText,
  DetailHeader,
  DetailList,
  DetailSection,
  Dialog,
  DisclosureSummary,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  Select,
  useTranslation,
  useWorkspaceRefresh,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { weekdays } from "../../../grid/names";
import { usePlanningCommand } from "../../../workspace/usePlanningCommand";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import { combineStudentFindings, isPreferenceFinding } from "../../analysis/findings";
import { placementApi } from "../api";
import { placementChanges } from "../placements";
import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;
export type PlacementDraft = { revision: string; replacements: AssignmentWeekPlacement[] };
export function PlacementReview({
  model,
  initial,
  onClose,
  onSaved,
  onBack,
}: {
  model: Model;
  initial: PlacementDraft;
  onClose: () => void;
  onSaved: () => void;
  onBack?: () => void;
}) {
  const { t, i18n } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [draft, setDraft] = useState(initial.replacements);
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
  const busy = preview.isPending || apply.isPending;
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
  const warnings = combineStudentFindings(
    preview.data?.issues.filter(
      (issue) => issue.severity !== "error" && !isPreferenceFinding(issue),
    ) ?? [],
  );
  const preferences = combineStudentFindings(
    preview.data?.issues.filter(isPreferenceFinding) ?? [],
  );
  const issueContext = {
    ...model,
    entries: [...model.entries, ...(preview.data?.before ?? []), ...(preview.data?.after ?? [])],
  };
  return (
    <Dialog
      open
      title={t("commands.previewTitle")}
      description={t("commands.previewHint")}
      onClose={onClose}
      busy={busy}
      size="wide"
    >
      <div className="ui-stack">
        {!onBack && (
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
                    {scope.terms.map((term, k) => (
                      <div
                        className="ui-form-grid"
                        key={term.entry_id ?? `${scope.teaching_assignment_id}:${k}`}
                      >
                        <Select
                          label={t("placement.day")}
                          value={term.day_of_week}
                          onValueChange={(value) =>
                            update(index, k, { day_of_week: Number(value) })
                          }
                        >
                          {weekdays().map((day, d) => (
                            <option key={day} value={d + 1}>
                              {day}
                            </option>
                          ))}
                        </Select>
                        <Select
                          label={t("placement.period")}
                          value={term.time_slot_id}
                          onValueChange={(value) => update(index, k, { time_slot_id: value })}
                        >
                          {model.slots.map((slot) => (
                            <option key={String(slot.id)} value={String(slot.id)}>
                              {String(slot.position)}
                              {": "}
                              {String(slot.start_time).slice(0, 5)}
                              {"–"}
                              {String(slot.end_time).slice(0, 5)}
                            </option>
                          ))}
                        </Select>
                        <Select
                          searchable
                          label={t("studio.room")}
                          value={term.room_id ?? ""}
                          onValueChange={(value) => update(index, k, { room_id: value || null })}
                        >
                          <option value="">{t("studio.noRoom")}</option>
                          {model.planning.rows("rooms").map((room) => (
                            <option key={String(room.id)} value={String(room.id)}>
                              {model.name(room.id, "rooms", t("studio.room"))}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ))}
                  </div>
                );
              })}
            </fieldset>
          </details>
        )}
        {preview.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : preview.isError ? (
          <ErrorState error={preview.error} onRetry={() => preview.mutate()} />
        ) : preview.data ? (
          <>
            <DetailHeader
              title={t(preview.data.can_apply ? "review.readyToApply" : "placement.conflicts")}
              metadata={<ValueText>{t("review.changeCount", { count: changes.length })}</ValueText>}
            />
            <DetailSection title={t("review.changes")}>
              {!changes.length && <p>{t("commands.emptyPreview")}</p>}
              <ul className="ui-plain-list">
                {changes.map((change) => {
                  const row = change.after ?? change.before ?? {};
                  const assignment = model.assignments.find(
                    (item) => item.id === row.teaching_assignment_id,
                  );
                  return (
                    <RecordRow
                      key={JSON.stringify(change)}
                      title={assignment ? model.subject(assignment) : t("commands.assignment")}
                      metadata={
                        <>
                          <Badge
                            kind="status"
                            tone={change.kind === "removed" ? "warning" : "info"}
                          >
                            {t(`review.change.${change.kind}`)}
                          </Badge>
                          {assignment && <Badge kind="group">{model.group(assignment)}</Badge>}
                          {assignment && (
                            <Badge kind="person">
                              {model.name(assignment.teacher_id, "users", t("studio.teacher"))}
                            </Badge>
                          )}
                          <Badge kind="week">
                            {t("loads.week", {
                              code: String(
                                model.weeks.find((week) => week.id === row.cycle_week_id)?.code ??
                                  "?",
                              ),
                            })}
                          </Badge>
                        </>
                      }
                    >
                      {change.before && change.after ? (
                        <DetailList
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
            </DetailSection>
            {!!blocking.length && (
              <DetailSection title={t("workspace.blocking")}>
                <PlanningIssues issues={blocking} context={issueContext} />
              </DetailSection>
            )}
            {!!warnings.length && (
              <details>
                <DisclosureSummary>
                  {t("review.warningCount", { count: warnings.length })}
                </DisclosureSummary>
                <PlanningIssues issues={warnings} context={issueContext} />
              </details>
            )}
            {!!preferences.length && (
              <details>
                <DisclosureSummary>
                  {t("review.preferenceCount", { count: preferences.length })}
                </DisclosureSummary>
                <p>{t("analysis.preferenceHint")}</p>
                <PlanningIssues issues={preferences} context={issueContext} />
              </details>
            )}
            {!!preview.data.unsupported_rules.length && <p>{t("commands.limits")}</p>}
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
                <PlanningRules unsupported={preview.data.unsupported_rules} />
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
        ) : (
          <Button onClick={() => preview.mutate()}>{t("commands.preview")}</Button>
        )}
        {apply.isError && <ErrorState error={apply.error} />}
        <FormActions
          onCancel={onClose}
          pending={busy}
          onBack={onBack}
          backLabel={t("review.editPlacement")}
          disabled={!preview.data?.can_apply || !changes.length}
          onSubmit={() => apply.mutate()}
          submitLabel={t("commands.apply")}
        />
      </div>
    </Dialog>
  );
}
