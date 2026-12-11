import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Button,
  DateBadge,
  DetailHeader,
  DetailList,
  Dialog,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useEffect, useRef, useState } from "react";

import { PlanningRules } from "../../analysis/components/PlanningRules";
import { GenerationHistory } from "../components/GenerationHistory";
import { GenerationPreview } from "../components/GenerationPreview";
import { GenerationDiagnostics, GenerationProgress } from "../components/GenerationProgress";
import { GenerationSetup } from "../components/GenerationSetup";
import { generationFailureMessage } from "../status";
import { useGeneration } from "../useGeneration";

export function TimetableGeneration({
  model,
  onClose,
  onPrepare,
  onReview,
  onCopy,
  embedded = false,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  embedded?: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onCopy?: () => void;
  onReview?: () => void;
}) {
  const { t } = useTranslation("timetable"),
    m = useGeneration(model);
  const [editing, setEditing] = useState(!m.runId);
  const workspaceRef = useRef<HTMLElement>(null);
  const revealWorkspace = () =>
    requestAnimationFrame(() => {
      workspaceRef.current?.focus({ preventScroll: true });
      workspaceRef.current?.scrollIntoView({ block: "start" });
    });
  const run = m.result.data?.run,
    result = m.result.data?.result;
  const active = !!run && ["queued", "running"].includes(run.status);
  const pending = m.start.isPending || m.control.isPending;
  const applied = !!run?.accepted_at;
  useEffect(() => {
    if (m.start.isSuccess) setEditing(false);
  }, [m.start.isSuccess]);
  const fresh = () => {
    m.newDraft();
    setEditing(true);
    revealWorkspace();
  };
  const failureKey = generationFailureMessage(run);
  const content = (
    <div className="ui-stack">
      {!editing && !embedded && <ValueText>{String(model.version.name ?? "")}</ValueText>}
      {editing ? (
        <GenerationSetup
          model={model}
          m={m}
          pending={pending}
          active={active}
          onPrepare={onPrepare}
          onCopy={onCopy}
          onOpenRun={() => setEditing(false)}
        />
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
                      variant="secondary"
                      disabled={pending}
                      onClick={() => {
                        m.setMode("full");
                        fresh();
                      }}
                    >
                      {t("generator.full")}
                    </Button>
                  )}
                  {model.writable && (
                    <Button
                      variant="secondary"
                      disabled={pending}
                      onClick={() => {
                        m.setMode("improve");
                        fresh();
                      }}
                    >
                      {t("generator.improve")}
                    </Button>
                  )}
                  {onReview && <Button onClick={onReview}>{t("generator.continueReview")}</Button>}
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
                              ? m.result.data?.total_differences === 0
                                ? "generator.existingBaseline"
                                : "generator.improvingHint"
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
                <GenerationProgress run={run} result={result} />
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
                {run.status === "succeeded" && run.termination_reason === "improvement_budget" && (
                  <p role="status">{t("generator.roundComplete")}</p>
                )}
                {!applied &&
                  model.writable &&
                  (["failed", "interrupted", "cancelled", "timed_out"].includes(run.status) ||
                    (run.status === "succeeded" &&
                      run.termination_reason === "improvement_budget")) && (
                    <div className="page-actions">
                      <Button
                        variant="secondary"
                        disabled={pending}
                        onClick={() => m.act("restart")}
                      >
                        {t(
                          run.termination_reason === "improvement_budget"
                            ? "generator.keepImproving"
                            : "generator.restart",
                        )}
                      </Button>
                    </div>
                  )}
                {result && (
                  <>
                    {!result.complete && <p>{t("generator.partialResult")}</p>}
                    <GenerationPreview
                      key={`${m.runId}:${run.attempt}`}
                      model={model}
                      runId={m.runId}
                      attempt={run.attempt}
                      onLoaded={m.setReviewedPreview}
                      result={result}
                      resultRevision={m.result.data?.result_revision ?? null}
                      action={
                        result.can_accept &&
                        model.writable && (
                          <div className="page-actions">
                            <Button
                              disabled={pending || m.result.isFetching || !m.canAccept}
                              onClick={() => m.act("accept")}
                            >
                              {t("generator.accept")}
                            </Button>
                          </div>
                        )
                      }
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
                  </>
                )}
              </>
            )}
            {applied && <GenerationProgress run={run} result={result} />}
            <details>
              <DisclosureSummary>{t("generator.diagnostics")}</DisclosureSummary>
              <div className="ui-stack">
                {result && (
                  <GenerationDiagnostics
                    run={run}
                    result={result}
                    comparison={
                      m.reviewedResult === m.result.data?.result_revision ? m.reviewedPreview : null
                    }
                  />
                )}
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
      {m.control.isError && (
        <ErrorState
          error={m.control.error}
          message={
            "reason" in m.control.error && m.control.error.reason === "generation_result_changed"
              ? t("generator.resultChanged")
              : undefined
          }
        />
      )}
      {!editing && !active && model.writable && !applied && (
        <div className="page-actions">
          <Button variant="secondary" disabled={pending} onClick={fresh}>
            {t("generator.new")}
          </Button>
        </div>
      )}
    </div>
  );
  const history = (
    <GenerationHistory
      model={m}
      editing={editing}
      pending={pending}
      active={active}
      onOpen={(id) => {
        m.setRunId(id);
        setEditing(false);
        revealWorkspace();
      }}
    />
  );
  return embedded ? (
    <section
      className="ui-stack outline-none"
      ref={workspaceRef}
      aria-label={t("generator.open")}
      tabIndex={-1}
    >
      {editing ? (
        content
      ) : (
        <Panel className="ui-stack">
          <PanelHeader title={t("generator.open")} />
          {content}
        </Panel>
      )}
      {history}
    </section>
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
      {history}
    </Dialog>
  );
}
