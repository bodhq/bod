import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { GenerationFindingFilter } from "../review";

import {
  Button,
  DateText,
  DetailList,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useTranslation,
  ValueText,
} from "@bod/core";
import {
  CalendarCheck2,
  ChartNoAxesCombined,
  CircleAlert,
  LoaderCircle,
  WandSparkles,
} from "lucide-react";
import { useRef, useState } from "react";

import { PlanningRules } from "../../analysis/components/PlanningRules";
import { GenerationHistory } from "../components/GenerationHistory";
import { GenerationPreferenceImpact } from "../components/GenerationPreferenceImpact";
import { GenerationPreview } from "../components/GenerationPreview";
import { GenerationDiagnostics, GenerationProgress } from "../components/GenerationProgress";
import { GenerationSetup } from "../components/GenerationSetup";
import { useGeneration } from "../hooks/useGeneration";
import {
  generationActive,
  generationDescription,
  generationFailureMessage,
  generationStatus,
} from "../status";

export function TimetableGeneration({
  model,
  onClose,
  onPrepare,
  onReview,
  onCopy,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onCopy?: () => void;
  onReview?: () => void;
}) {
  const { t } = useTranslation("timetable"),
    m = useGeneration(model);
  const editing = !m.runId;
  const [inspecting, setInspecting] = useState<{ id: string; filter?: GenerationFindingFilter }>();
  const workspaceRef = useRef<HTMLElement>(null);
  const revealWorkspace = () =>
    requestAnimationFrame(() => {
      workspaceRef.current?.focus({ preventScroll: true });
      workspaceRef.current?.scrollIntoView({ block: "start" });
    });
  const run = m.result.data?.run,
    result = m.result.data?.result;
  const active = !!run && generationActive(run);
  const pending = m.start.isPending || m.control.isPending || m.reloadInputs.isPending;
  const applied = !!run?.accepted_at;
  const stale =
    !!run &&
    !applied &&
    (!!result?.blocking_reasons?.includes("stale_revision") ||
      (!!model.data.overview && run.revision !== model.data.overview.revision));
  const resumable =
    !!run &&
    !stale &&
    !applied &&
    !active &&
    model.writable &&
    (["failed", "interrupted", "cancelled", "timed_out"].includes(run.status) ||
      (run.status === "succeeded" && run.termination_reason === "improvement_budget"));
  const fresh = () => {
    m.newDraft();
    setInspecting(undefined);
    revealWorkspace();
  };
  const inspectionId = `${m.runId}:${run?.attempt}`;
  const failureKey = generationFailureMessage(run);
  const showPreview = !applied && ((!active && !stale) || inspecting?.id === inspectionId);
  const showImpact = active && !stale && !showPreview && result?.complete;
  const description = generationDescription(run, result, stale, m.result.data?.total_differences);
  const content = (
    <div className="ui-stack">
      {editing && (m.latestRuns.isPending || (m.activeRun && !m.latestRuns.isError)) ? (
        <LoadingState layout="inline">{t("generator.loadingRun")}</LoadingState>
      ) : editing ? (
        <GenerationSetup
          model={model}
          m={m}
          pending={pending}
          onPrepare={onPrepare}
          onCopy={onCopy}
        />
      ) : m.result.isPending ? (
        <LoadingState>{t("generator.loadingRun")}</LoadingState>
      ) : m.result.isError ? (
        <ErrorState error={m.result.error} onRetry={m.result.refetch} />
      ) : (
        run && (
          <>
            <PanelHeader
              title={<span role="status">{t(generationStatus(run, result, stale))}</span>}
              icon={
                active ? (
                  <LoaderCircle className="motion-safe:animate-spin" size={20} />
                ) : stale || !result?.complete ? (
                  <CircleAlert size={20} />
                ) : (
                  <CalendarCheck2 size={20} />
                )
              }
              description={description && t(description)}
              actions={
                !applied && (
                  <div className="generation-actions">
                    {(active || stale) && result && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setInspecting(showPreview ? undefined : { id: inspectionId })
                        }
                      >
                        {t(
                          showPreview
                            ? active
                              ? "generator.viewProgress"
                              : "generator.hidePreview"
                            : "generator.previewLessons",
                        )}
                      </Button>
                    )}
                    {active ? (
                      <Button
                        variant={
                          !stale && result?.complete && run.status === "running"
                            ? "primary"
                            : "secondary"
                        }
                        disabled={pending || run.cancel_requested}
                        onClick={() => m.act("cancel")}
                      >
                        {t(
                          !stale && result?.complete && run.status === "running"
                            ? "generator.finish"
                            : "generator.cancel",
                        )}
                      </Button>
                    ) : (
                      model.writable && (
                        <>
                          {!stale && result?.can_accept && (
                            <Button
                              disabled={pending || m.result.isFetching || !m.canAccept}
                              onClick={() => m.act("accept")}
                            >
                              {t("generator.accept")}
                            </Button>
                          )}
                          <Button
                            variant={stale ? "primary" : "secondary"}
                            disabled={pending}
                            onClick={fresh}
                          >
                            {t("generator.new")}
                          </Button>
                          {resumable && !m.activeRun && (
                            <Button
                              variant={result?.can_accept ? "secondary" : "primary"}
                              disabled={pending}
                              onClick={() => m.act("restart")}
                            >
                              {t(
                                result?.complete ? "generator.keepImproving" : "generator.restart",
                              )}
                            </Button>
                          )}
                        </>
                      )
                    )}
                  </div>
                )
              }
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
                {stale && (
                  <ValueText tone="warning">
                    {t(active ? "generator.runStale" : "generator.previewStale")}
                  </ValueText>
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
                {!stale &&
                  !result?.complete &&
                  (["infeasible", "timed_out", "cancelled", "interrupted"] as string[]).includes(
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
                {result && showPreview && (
                  <>
                    {!result.complete && <p>{t("generator.partialResult")}</p>}
                    {result.blocking_reasons?.some(
                      (reason) =>
                        ![
                          "result_incomplete",
                          "run_not_succeeded",
                          "stale_revision",
                          "run_already_accepted",
                        ].includes(reason),
                    ) && <ValueText tone="danger">{t("generator.blockedInvalid")}</ValueText>}
                  </>
                )}
              </>
            )}
            {applied && <GenerationProgress run={run} result={result} />}
          </>
        )
      )}
      {m.start.isError && !m.staleStart && (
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
    </div>
  );
  const history = (
    <GenerationHistory
      model={m}
      stale={stale}
      editing={editing}
      pending={pending}
      active={active}
      onOpen={(id) => {
        m.setRunId(id);
        setInspecting(undefined);
        revealWorkspace();
      }}
    />
  );
  return (
    <section
      className="ui-stack outline-none"
      ref={workspaceRef}
      aria-label={t("generator.open")}
      tabIndex={-1}
    >
      {editing ? content : <Panel className="ui-stack">{content}</Panel>}
      {showImpact && (
        <Panel className="ui-stack">
          <PanelHeader
            title={t("generator.peopleTitle")}
            icon={<ChartNoAxesCombined size={19} />}
          />
          <GenerationPreferenceImpact
            issues={result.issues}
            onFindings={(filter) => setInspecting({ id: inspectionId, filter })}
          />
        </Panel>
      )}
      {run && result && showPreview && (
        <Panel className="ui-stack">
          <PanelHeader
            title={String(model.version.name ?? t("generator.proposal"))}
            icon={<WandSparkles size={19} />}
          />
          <GenerationPreview
            key={inspectionId}
            initialFilter={inspecting?.id === inspectionId ? inspecting.filter : undefined}
            active={active}
            model={model}
            runId={m.runId}
            attempt={run.attempt}
            onLoaded={m.setReviewedPreview}
            result={result}
            resultRevision={m.result.data?.result_revision ?? null}
          />
        </Panel>
      )}
      {run && (
        <Panel>
          <details>
            <DisclosureSummary>{t("generator.diagnostics")}</DisclosureSummary>
            <div className="ui-stack">
              {result && (
                <GenerationDiagnostics
                  result={result}
                  comparison={
                    m.reviewedResult === m.result.data?.result_revision ? m.reviewedPreview : null
                  }
                />
              )}
              <DetailList
                items={[
                  {
                    key: "started",
                    label: t("generator.historyTime"),
                    value: <DateText value={run.started_at ?? run.created_at} includeTime />,
                  },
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
        </Panel>
      )}
      {!active && history}
    </section>
  );
}
