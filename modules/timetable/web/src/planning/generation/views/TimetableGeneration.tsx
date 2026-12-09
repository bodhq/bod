import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Badge,
  Button,
  ChoiceGroup,
  DateBadge,
  DetailHeader,
  DetailList,
  DetailSection,
  Dialog,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useEffect, useState } from "react";

import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { PlanningRules } from "../../analysis/components/PlanningRules";
import { analysisCs } from "../../analysis/messages";
import { PlacementTerms } from "../../editor/components/PlacementTerms";
import { generationFailureMessage } from "../status";
import { useGeneration } from "../useGeneration";

export function TimetableGeneration({
  model,
  onClose,
  onPrepare,
  onCopy,
  embedded = false,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  embedded?: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onCopy?: () => void;
}) {
  const { t, i18n } = useTranslation("timetable"),
    m = useGeneration(model);
  const [editing, setEditing] = useState(!m.runId);
  const run = m.result.data?.run,
    result = m.result.data?.result;
  const lockedInputs = model.data.overview?.plan_editable === false;
  const active = !!run && ["queued", "running"].includes(run.status);
  const pending = m.start.isPending || m.control.isPending;
  const applied = !!run?.accepted_at;
  const limits = m.capabilities.data;
  useEffect(() => {
    if (m.start.isSuccess) setEditing(false);
  }, [m.start.isSuccess]);
  const fresh = () => {
    m.newDraft();
    setEditing(true);
  };
  const failureKey = generationFailureMessage(run);
  const content = (
    <div className="ui-stack">
      {!editing && !embedded && <ValueText>{String(model.version.name ?? "")}</ValueText>}
      {editing ? (
        <fieldset disabled={pending || !model.writable} className="ui-stack">
          {m.capabilities.isPending && (
            <LoadingState layout="inline">{t("generator.loadingLimits")}</LoadingState>
          )}
          {m.capabilities.isError && (
            <ErrorState error={m.capabilities.error} onRetry={m.capabilities.refetch} />
          )}
          {m.activeRun && (
            <DetailSection
              title={t("generator.activeTitle")}
              actions={
                <Button
                  onClick={() => {
                    if (!m.activeRun) return;
                    m.setRunId(m.activeRun.id);
                    setEditing(false);
                  }}
                >
                  {t("generator.openActive")}
                </Button>
              }
            >
              <p>{t("generator.alreadyActive")}</p>
            </DetailSection>
          )}
          {m.latestRuns.isError && (
            <ErrorState error={m.latestRuns.error} onRetry={m.latestRuns.refetch} />
          )}
          {m.readiness.isPending && (
            <LoadingState layout="inline">{t("generator.checkingInputs")}</LoadingState>
          )}
          {m.readiness.isError && (
            <ErrorState error={m.readiness.error} onRetry={m.readiness.refetch} />
          )}
          {!!m.shortages.length && (
            <div className="ui-stack">
              <p>{t("generator.readinessBlocked")}</p>
              <ul className="ui-plain-list">
                {m.shortages.map((finding) => (
                  <RecordRow
                    key={JSON.stringify(finding)}
                    title={
                      `analysis.${finding.code}` in analysisCs
                        ? t(`analysis.${finding.code}` as "analysis.otherFinding")
                        : t("analysis.otherFinding")
                    }
                  >
                    <ul className="ui-stack">
                      {model.assignments
                        .filter(
                          (assignment) =>
                            finding.teaching_assignment_ids?.includes(String(assignment.id)) ||
                            (finding.resource_type === "assignment" &&
                              finding.resource_id === assignment.id),
                        )
                        .map((assignment) => (
                          <li key={String(assignment.id)}>{model.label(assignment)}</li>
                        ))}
                    </ul>
                  </RecordRow>
                ))}
              </ul>
              {onPrepare && (
                <Button variant="secondary" onClick={() => onPrepare("prepare")}>
                  {t("generator.checkInputs")}
                </Button>
              )}
            </div>
          )}
          <DetailSection title={t("generator.mode")}>
            <ChoiceGroup
              layout="grid"
              className="planner-generation-modes"
              label={t("generator.mode")}
              value={m.mode}
              onChange={(value) => m.setMode(value as typeof m.mode)}
              options={(limits?.modes ?? []).map((value) => ({
                value,
                label: t(`generator.${value}`),
                content: (
                  <span className="planner-generation-mode">
                    <strong>{t(`generator.${value}`)}</strong>
                    <span>{t(`generator.${value}Hint`)}</span>
                  </span>
                ),
              }))}
            />
          </DetailSection>
          <div className="planner-generation-settings">
            <DetailSection title={t("generator.scope")}>
              <DetailList
                items={[
                  { key: "selection", label: t("generator.assignments"), value: m.selectedCount },
                ]}
              />
              <ChoiceGroup
                label={t("generator.scope")}
                value={m.scope}
                onChange={m.setScope}
                options={[
                  { value: "all", label: t("generator.all") },
                  ...(m.inputs.filtered
                    ? [
                        {
                          value: "view",
                          label:
                            m.inputs.group && !m.inputs.teacher
                              ? t("workspace.groupGeneration", {
                                  name: model.name(
                                    m.inputs.group,
                                    "teaching_groups",
                                    t("studio.group"),
                                  ),
                                })
                              : t("workspace.viewGeneration"),
                        },
                      ]
                    : []),
                  ...(m.inputs.assignment
                    ? [{ value: "selected", label: t("generator.selected") }]
                    : []),
                ]}
              />
              {m.scope !== "all" && <p>{t("generator.filteredHint")}</p>}
            </DetailSection>
            <DetailSection
              title={t("generator.rulesTitle")}
              actions={
                onPrepare && (
                  <Button
                    variant="secondary"
                    disabled={active}
                    onClick={() => onPrepare("preferences")}
                  >
                    {t("generator.editRules")}
                  </Button>
                )
              }
            >
              <p>{t("generator.rulesHint")}</p>
              <p>{t("generator.searchHint")}</p>
            </DetailSection>
          </div>
          {limits?.max_selected_assignments != null &&
            m.selectedCount > limits.max_selected_assignments && (
              <p role="status">
                {t("generator.selectionLimit", {
                  count: m.selectedCount,
                  max: limits.max_selected_assignments,
                })}
              </p>
            )}
          {!!m.inputProblems.length && (
            <div className="ui-stack">
              <p>{t("generator.inputsTitle")}</p>
              <p>{t("generator.inputsHint")}</p>
              {lockedInputs &&
                m.inputProblems.some((problem) => ["cycle", "teaching"].includes(problem.step)) && (
                  <p>{t("generator.lockedInputs")}</p>
                )}
              <ul className="ui-plain-list">
                {m.inputProblems.map((problem) => (
                  <RecordRow
                    key={`${problem.kind}:${problem.assignmentId ?? ""}`}
                    title={
                      problem.assignmentId
                        ? model.label(
                            model.assignments.find((row) => row.id === problem.assignmentId) ?? {},
                          )
                        : t(`generator.input.${problem.kind}`)
                    }
                    metadata={
                      <>
                        <Badge kind="status" tone="warning">
                          {t(`generator.input.${problem.kind}`)}
                        </Badge>
                        {problem.weekIds?.map((id) => (
                          <Badge key={id} kind="week">
                            {model.weeks.find((row) => row.id === id)?.code}
                          </Badge>
                        ))}
                      </>
                    }
                    actions={
                      onPrepare && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            lockedInputs && ["cycle", "teaching"].includes(problem.step) && onCopy
                              ? onCopy()
                              : onPrepare(problem.step, problem.assignmentId)
                          }
                        >
                          {t(
                            lockedInputs && ["cycle", "teaching"].includes(problem.step) && onCopy
                              ? "copy.createAnEditableCopy"
                              : problem.kind === "excess"
                                ? "studio.manual"
                                : "generator.fixInputs",
                          )}
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
              {!onPrepare && <p>{t("generator.inputsUnavailable")}</p>}
            </div>
          )}
          <div className="page-actions">
            <Button
              disabled={!m.valid || active || !!m.inputProblems.length}
              isLoading={m.start.isPending}
              onClick={() => m.start.mutate()}
            >
              {t("generator.start")}
            </Button>
          </div>
        </fieldset>
      ) : m.result.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : m.result.isError ? (
        <ErrorState error={m.result.error} onRetry={m.result.refetch} />
      ) : (
        run && (
          <>
            <DetailHeader
              title={t(
                applied
                  ? "commands.applied"
                  : active && result?.complete
                    ? "generator.optimizing"
                    : `generator.${run.status}`,
              )}
              metadata={<DateBadge value={run.created_at} />}
            />
            {applied ? (
              <>
                <p role="status">{t("generator.alreadyApplied")}</p>
                <div className="page-actions">
                  {model.writable && (
                    <Button
                      disabled={pending}
                      onClick={() => {
                        m.setMode("full");
                        fresh();
                      }}
                    >
                      {t("generator.full")}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={onClose}>
                    {t("generator.finished")}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {active && (
                  <>
                    <p role="status">
                      {t(
                        run.cancel_requested
                          ? "generator.cancelRequested"
                          : run.status === "queued"
                            ? "generator.queuedHint"
                            : result?.complete
                              ? "generator.improvingHint"
                              : "generator.runningHint",
                      )}
                    </p>
                    <div className="page-actions">
                      <Button
                        variant={
                          result?.complete && run.status === "running" ? "primary" : "secondary"
                        }
                        disabled={pending || run.cancel_requested}
                        onClick={() => m.act("cancel")}
                      >
                        {t(
                          result?.complete && run.status === "running"
                            ? "generator.finish"
                            : "generator.cancel",
                        )}
                      </Button>
                    </div>
                  </>
                )}
                {run.status === "failed" && (
                  <ErrorState
                    title={t("generator.failedTitle")}
                    message={t(failureKey)}
                    action={
                      run.termination_reason === "invalid_inputs" && onPrepare ? (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            onPrepare?.(
                              run.error_reason === "calendar_incomplete"
                                ? "calendar"
                                : run.error_reason === "time_grid_empty"
                                  ? "setup"
                                  : "prepare",
                            )
                          }
                        >
                          {t("generator.checkInputs")}
                        </Button>
                      ) : undefined
                    }
                  />
                )}
                {(["infeasible", "timed_out", "cancelled", "interrupted"] as string[]).includes(
                  run.status,
                ) && (
                  <p>
                    {t(
                      run.status === "infeasible"
                        ? "generator.infeasibleHint"
                        : run.status === "timed_out"
                          ? run.termination_reason === "node_limit"
                            ? "generator.nodeLimitHint"
                            : "generator.timedOutHint"
                          : run.status === "cancelled"
                            ? "generator.cancelledHint"
                            : "generator.error.worker_stopped",
                    )}
                  </p>
                )}
                {result && (
                  <>
                    {result.placed_periods != null && result.required_periods != null && (
                      <p role="status">
                        {t("generator.placementProgress", {
                          placed: result.placed_periods,
                          required: result.required_periods,
                        })}
                      </p>
                    )}
                    {!active && (
                      <p>
                        {t(result.complete ? "generator.readyHint" : "generator.partialResult")}
                      </p>
                    )}
                    {!result.verification_complete && (
                      <>
                        <Badge kind="status" tone="warning">
                          {t("generator.limitedVerification")}
                        </Badge>
                        <p>{t("generator.reviewWarnings")}</p>
                      </>
                    )}
                    {result.confirmation_required && <p>{t("generator.confirmWarnings")}</p>}
                    <PlanningIssues
                      issues={m.issues}
                      context={{
                        assignments: model.assignments,
                        subject: model.subject,
                        group: model.group,
                        name: model.name,
                      }}
                    />
                    {!!result.blocking_reasons?.some(
                      (reason) => !["result_incomplete", "run_not_succeeded"].includes(reason),
                    ) && (
                      <ul>
                        {result.blocking_reasons
                          .filter(
                            (reason) =>
                              !["result_incomplete", "run_not_succeeded"].includes(reason),
                          )
                          .map((reason) => (
                            <li key={reason}>
                              {t(
                                reason === "stale_revision"
                                  ? "generator.blockedChanged"
                                  : reason === "result_incomplete"
                                    ? "generator.partialResult"
                                    : reason === "run_already_accepted"
                                      ? "generator.alreadyApplied"
                                      : reason === "run_not_succeeded"
                                        ? "generator.blockedRun"
                                        : "generator.blockedInvalid",
                              )}
                            </li>
                          ))}
                      </ul>
                    )}
                    <details>
                      <DisclosureSummary>{t("generator.previewLessons")}</DisclosureSummary>
                      <ul className="ui-plain-list">
                        {result.replacements.map((scope) => (
                          <RecordRow
                            key={`${scope.teaching_assignment_id}:${scope.cycle_week_id}`}
                            title={model.label(
                              model.assignments.find(
                                (a) => a.id === scope.teaching_assignment_id,
                              ) ?? {},
                            )}
                            metadata={
                              <Badge kind="week">
                                {model.weeks.find((row) => row.id === scope.cycle_week_id)?.code}
                              </Badge>
                            }
                          >
                            <PlacementTerms model={model} rows={scope.terms} />
                          </RecordRow>
                        ))}
                      </ul>
                      <Pagination
                        offset={m.offset}
                        pageSize={20}
                        count={result.replacements.length}
                        total={m.result.data?.total_replacements}
                        onChange={m.setOffset}
                        pending={m.result.isFetching}
                      />
                    </details>
                    {result.can_accept && model.writable && (
                      <div className="page-actions">
                        <Button
                          disabled={pending || m.result.isFetching || !result.can_accept}
                          onClick={() => m.act("accept")}
                        >
                          {t("generator.accept")}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            <details>
              <DisclosureSummary>{t("generator.diagnostics")}</DisclosureSummary>
              <div className="ui-stack">
                <DetailList
                  items={[
                    {
                      key: "id",
                      label: t("generator.runId"),
                      value: <ValueText>{run.id}</ValueText>,
                    },
                    ...(run.error_reason
                      ? [
                          {
                            key: "reason",
                            label: t("generator.failureCode"),
                            value: <ValueText>{run.error_reason}</ValueText>,
                          },
                        ]
                      : []),
                  ]}
                />
                {run.evaluated_nodes > 0 && (
                  <p>{t("generator.progress", { count: run.evaluated_nodes })}</p>
                )}
                {run.status === "succeeded" && run.termination_reason === "node_limit" && (
                  <p>{t("generator.nodeLimitHint")}</p>
                )}
                {run.status === "succeeded" && run.termination_reason === "time_limit" && (
                  <p>{t("generator.timedOutHint")}</p>
                )}
                {result && (
                  <>
                    <p>{t("generator.penalty", { value: result.soft_penalty })}</p>
                    <PlanningRules
                      checked={result.checked_rules}
                      unsupported={result.unsupported_rules}
                    />
                  </>
                )}
                {model.writable &&
                  ["failed", "interrupted", "cancelled", "timed_out"].includes(run.status) && (
                    <Button variant="secondary" disabled={pending} onClick={() => m.act("restart")}>
                      {t("generator.restart")}
                    </Button>
                  )}
              </div>
            </details>
          </>
        )
      )}
      {m.start.isError && (
        <ErrorState
          error={m.start.error}
          message={
            "reason" in m.start.error && m.start.error.reason === "generation_already_active"
              ? t("generator.alreadyActive")
              : undefined
          }
        />
      )}
      {m.control.isError && <ErrorState error={m.control.error} />}
      {!editing && !active && model.writable && !applied && (
        <div className="page-actions">
          <Button variant="secondary" disabled={pending} onClick={fresh}>
            {t("generator.new")}
          </Button>
        </div>
      )}
      {m.runs.isSuccess && !!m.runs.data.length && (
        <DetailSection title={t("generator.historyTitle")}>
          <Select
            searchable
            label={t("generator.runs")}
            value={m.runId}
            onValueChange={(value) => {
              if (!value) fresh();
              else {
                m.setRunId(value);
                setEditing(false);
              }
            }}
            disabled={pending || active}
          >
            <option value="">{t("generator.new")}</option>
            {m.runs.data.map((row) => (
              <option key={row.id} value={row.id}>
                {new Date(row.created_at).toLocaleString(i18n.resolvedLanguage)}{" "}
                {t(
                  row.accepted_at
                    ? "commands.applied"
                    : `generator.${row.id === run?.id ? run.status : row.status}`,
                )}
              </option>
            ))}
          </Select>
          <Pagination
            offset={m.runOffset}
            count={m.runs.data.length}
            pageSize={20}
            onChange={m.setRunOffset}
            pending={m.runs.isFetching}
          />
        </DetailSection>
      )}
      {m.runs.isError && <ErrorState error={m.runs.error} onRetry={m.runs.refetch} />}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("generator.open")}
        description={editing ? t("generator.simpleHint") : undefined}
      />
      {content}
    </Panel>
  ) : (
    <Dialog
      open
      title={t("generator.open")}
      description={editing ? t("generator.simpleHint") : undefined}
      onClose={onClose}
      busy={pending}
      showCancel
      size="wide"
    >
      {content}
    </Dialog>
  );
}
