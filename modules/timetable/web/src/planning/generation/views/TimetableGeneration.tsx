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
  Pagination,
  Panel,
  PanelHeader,
  Select,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useEffect, useState } from "react";

import { PlanningRules } from "../../analysis/components/PlanningRules";
import { GenerationPreview } from "../components/GenerationPreview";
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
  const { t, i18n } = useTranslation("timetable"),
    m = useGeneration(model);
  const [editing, setEditing] = useState(!m.runId);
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
                      disabled={pending}
                      onClick={() => {
                        m.setMode("full");
                        fresh();
                      }}
                    >
                      {t("generator.full")}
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
                    <DetailList
                      items={[
                        ...(result.placed_periods != null && result.required_periods != null
                          ? [
                              {
                                key: "placed",
                                label: t("generator.placedLabel"),
                                value: t("generator.placedValue", {
                                  placed: result.placed_periods,
                                  required: result.required_periods,
                                }),
                              },
                            ]
                          : []),
                        {
                          key: "score",
                          label: t("generator.preferenceScore"),
                          value: new Intl.NumberFormat(i18n.resolvedLanguage).format(
                            result.soft_penalty,
                          ),
                        },
                        {
                          key: "checked",
                          label: t("generator.verificationLabel"),
                          value: t(
                            result.verification_complete
                              ? "generator.verifiedResult"
                              : "generator.limitedVerification",
                          ),
                        },
                      ]}
                    />
                    {!active && (
                      <p>
                        {t(result.complete ? "generator.readyHint" : "generator.partialResult")}
                      </p>
                    )}
                    {!result.verification_complete && <p>{t("generator.reviewWarnings")}</p>}

                    {result.can_accept && model.writable && (
                      <div className="page-actions">
                        <Button
                          disabled={
                            pending ||
                            m.result.isFetching ||
                            !result.can_accept ||
                            !m.reviewedResult ||
                            m.reviewedResult !== m.result.data?.result_revision
                          }
                          onClick={() => m.act("accept")}
                        >
                          {t("generator.accept")}
                        </Button>
                      </div>
                    )}
                    {m.reviewedResult && m.reviewedResult !== m.result.data?.result_revision && (
                      <p role="status">{t("generator.resultChanged")}</p>
                    )}
                    <GenerationPreview
                      key={`${m.runId}:${run.attempt}`}
                      model={model}
                      runId={m.runId}
                      attempt={run.attempt}
                      onLoaded={m.setReviewedResult}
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
            {!applied &&
              model.writable &&
              ["failed", "interrupted", "cancelled", "timed_out"].includes(run.status) && (
                <Button variant="secondary" disabled={pending} onClick={() => m.act("restart")}>
                  {t("generator.restart")}
                </Button>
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
      {m.runs.isSuccess && !!m.runs.data.length && (
        <details>
          <DisclosureSummary>{t("generator.historyTitle")}</DisclosureSummary>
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
        </details>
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
