import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { GenerationFindingFilter } from "../review";

import {
  Button,
  DateText,
  DetailList,
  Dialog,
  ErrorState,
  InfoButton,
  InlineNotice,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  Stack,
  SupportingText,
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
  needsGenerationReview,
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
  const [diagnostics, setDiagnostics] = useState(false);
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
      (run.status === "succeeded" &&
        (run.termination_reason === "improvement_budget" ||
          run.termination_reason === "time_limit")));
  const fresh = () => {
    m.newDraft();
    setInspecting(undefined);
    revealWorkspace();
  };
  const inspectionId = `${m.runId}:${run?.attempt}`;
  const failureKey = generationFailureMessage(run);
  const showPreview =
    !!result && !applied && ((!active && !stale) || inspecting?.id === inspectionId);
  const showImpact = active && !stale && !showPreview && result?.complete;
  const changes = m.result.data?.placement_changes;
  const description = generationDescription(
    run,
    result,
    stale,
    changes ? changes.changed + changes.added + changes.removed : undefined,
  );
  const content = (
    <Stack>
      {editing && (m.latestRuns.isPending || (m.activeRun && !m.latestRuns.isError)) ? (
        <LoadingState layout="detail">{t("generator.loadingRun")}</LoadingState>
      ) : editing ? (
        <GenerationSetup
          model={model}
          m={m}
          pending={pending}
          onPrepare={onPrepare}
          onCopy={onCopy}
        />
      ) : m.result.isPending ? (
        <LoadingState layout="detail">{t("generator.loadingRun")}</LoadingState>
      ) : m.result.isError && !run ? (
        <Stack spacing="compact">
          <ErrorState error={m.result.error} onRetry={m.result.refetch} />
          <div className="page-actions">
            <Button variant="secondary" onClick={fresh}>
              {t("generator.backToSetup")}
            </Button>
          </div>
        </Stack>
      ) : (
        run && (
          <>
            <PanelHeader
              variant="page"
              title={
                <span role="status">
                  {t(
                    run.status === "running" && !run.cancel_requested
                      ? result?.complete
                        ? "generator.optimizing"
                        : "generator.phase.unknown"
                      : generationStatus(run, result, stale),
                  )}
                </span>
              }
              icon={
                active ? (
                  <LoaderCircle className="motion-safe:animate-spin" size={20} />
                ) : stale || !result?.complete || (!applied && needsGenerationReview(result)) ? (
                  <CircleAlert size={20} />
                ) : (
                  <CalendarCheck2 size={20} />
                )
              }
              description={
                description ? (
                  t(description)
                ) : (
                  <DateText value={run.started_at ?? run.created_at} includeTime />
                )
              }
            />
            <PanelToolbar>
              {!applied && (
                <>
                  {(active || stale) && result && (
                    <Button
                      variant="secondary"
                      onClick={() => setInspecting(showPreview ? undefined : { id: inspectionId })}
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
                      isLoading={m.control.isPending && m.control.variables?.action === "cancel"}
                      disabled={
                        pending || run.cancel_requested || !model.writable || m.result.isError
                      }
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
                            isLoading={
                              m.control.isPending && m.control.variables?.action === "accept"
                            }
                            disabled={
                              pending || m.result.isError || m.result.isFetching || !m.canAccept
                            }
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
                            isLoading={
                              m.control.isPending && m.control.variables?.action === "restart"
                            }
                            disabled={pending || m.result.isError}
                            onClick={() => m.act("restart")}
                          >
                            {t(result?.complete ? "generator.keepImproving" : "generator.restart")}
                          </Button>
                        )}
                      </>
                    )
                  )}
                </>
              )}
            </PanelToolbar>
            {applied ? (
              <InlineNotice
                kind="ready"
                title={t("generator.alreadyApplied")}
                description={t("generator.publishSeparate")}
                actions={
                  <>
                    {onReview && (
                      <Button onClick={onReview}>{t("generator.continueReview")}</Button>
                    )}
                    <Button variant="secondary" onClick={onClose}>
                      {t("generator.finished")}
                    </Button>
                    {model.writable && (
                      <Button variant="secondary" disabled={pending} onClick={fresh}>
                        {t("generator.new")}
                      </Button>
                    )}
                  </>
                }
              />
            ) : (
              <>
                {stale && (
                  <SupportingText tone="warning">
                    {t(
                      active
                        ? "generator.runStale"
                        : result
                          ? "generator.previewStale"
                          : "generator.staleWithoutProposal",
                    )}
                  </SupportingText>
                )}
                {!model.writable && !active && (
                  <div className="page-actions">
                    <Button variant="secondary" onClick={fresh}>
                      {t("generator.backToSetup")}
                    </Button>
                  </div>
                )}
                {model.writable &&
                  !active &&
                  !stale &&
                  result?.can_accept &&
                  !m.reviewedPreview && (
                    <SupportingText>{t("generator.checkPreview")}</SupportingText>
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
                              : failureKey,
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
            {m.result.isError && (
              <ErrorState
                title={t("generator.refreshFailed")}
                action={
                  <Button
                    variant="secondary"
                    isLoading={m.result.isFetching}
                    onClick={() => void m.result.refetch()}
                  >
                    {t("generator.retryRefresh")}
                  </Button>
                }
              />
            )}
            <GenerationProgress stale={stale} run={run} result={result} changes={changes} />
          </>
        )
      )}
      {editing && m.start.isError && !m.staleStart && (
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
    </Stack>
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
      {editing ? content : <Panel stack>{content}</Panel>}
      {showImpact && (
        <Panel stack>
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
        <Panel stack>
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
        <div className="page-actions">
          <InfoButton label={t("generator.diagnostics")} onClick={() => setDiagnostics(true)} />
          {diagnostics && (
            <Dialog
              open
              title={t("generator.diagnostics")}
              showCancel
              size="wide"
              onClose={() => setDiagnostics(false)}
            >
              <Stack>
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
                  <SupportingText>{t("generator.nodeLimitHint")}</SupportingText>
                )}
                {run.status === "succeeded" && run.termination_reason === "time_limit" && (
                  <SupportingText>{t("generator.timedOutHint")}</SupportingText>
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
              </Stack>
            </Dialog>
          )}
        </div>
      )}
      {!active && history}
    </section>
  );
}
