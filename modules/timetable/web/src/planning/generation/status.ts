import type { GenerationResult, GenerationRunRead } from "@bod/api-client/types.gen";

export function needsGenerationReview(result?: GenerationResult | null) {
  return (
    !!result?.complete &&
    (!result.verification_complete ||
      result.confirmation_required ||
      (result.quality_history?.at(-1)?.missing_rooms ?? 0) > 0)
  );
}

export function generationActive(run: GenerationRunRead) {
  return run.status === "running" || run.status === "queued";
}

export function generationStatus(
  run: GenerationRunRead,
  result?: GenerationResult | null,
  stale = false,
) {
  if (run.accepted_at) return "commands.applied";
  if (generationActive(run)) {
    if (run.cancel_requested) return "generator.cancelRequested";
    if (run.status === "queued") return "generator.phase.queued";
    if (result?.complete && run.search_progress?.phase === "seeding")
      return "generator.preparingNext";
    return `generator.phase.${run.search_progress?.phase ?? "unknown"}` as const;
  }
  if (stale) return "generator.stale";
  if (run.status === "timed_out" && run.termination_reason === "node_limit" && !result?.can_accept)
    return "generator.nodeLimit";
  if (result?.complete && result.can_accept)
    return needsGenerationReview(result) ? "generator.checkProposal" : "generator.succeeded";
  // seznam potvrzuje jen ulozeny vysledek, jeho pouzitelnost overi az detail
  if (!result && run.has_result && run.status !== "failed" && run.status !== "infeasible")
    return "generator.savedProposal";
  return `generator.${run.status}` as const;
}

export function generationDescription(
  run: GenerationRunRead | undefined,
  result: GenerationResult | null | undefined,
  stale: boolean,
  differences?: number,
) {
  if (!run || stale || run.accepted_at || (run.cancel_requested && generationActive(run))) return;
  if (run.status === "queued") return "generator.queuedHint";
  if (!generationActive(run)) {
    if (!result?.complete || !result.can_accept) return;
    if (run.status === "cancelled") return "generator.savedAfterStop";
    if (run.status === "interrupted") return "generator.savedAfterInterruption";
    if (run.termination_reason === "time_limit") return "generator.savedAfterTime";
    if (run.termination_reason === "node_limit") return "generator.savedAfterLimit";
    if (run.termination_reason === "improvement_budget") return "generator.savedAfterBudget";
    return "generator.readyHint";
  }
  if (!result?.complete) return "generator.runningHint";
  if (needsGenerationReview(result) || result.soft_penalty === 0) return;
  if (run.search_progress?.phase === "local_search" && (run.search_progress.cycle ?? 0) > 1)
    return "generator.strategyChange";
  return differences === 0 ? "generator.existingBaseline" : "generator.improvingHint";
}

const inputMessages = {
  workload_missing: "generator.error.workload",
  block_workload: "generator.error.block",
  block_length: "generator.error.block",
  block_assignment_invalid: "generator.error.block",
  calendar_incomplete: "generator.error.calendar",
  time_grid_empty: "generator.error.bells",
  generation_setup_missing: "generator.error.setup",
  generation_period_invalid: "generator.error.period",
  assignment_limit: "generator.error.limits",
  cycle_week_limit: "generator.error.limits",
  search_depth_limit: "generator.error.limits",
  teacher_invalid: "generator.error.teacher",
  assignment_outside_plan: "generator.error.assignment",
} as const;

export function generationFailureMessage(run: GenerationRunRead | undefined) {
  const reason = run?.error_reason ?? "";
  if (Object.hasOwn(inputMessages, reason))
    return inputMessages[reason as keyof typeof inputMessages];
  if (reason === "solver_failure") return "generator.error.solver_failure";
  if (run?.termination_reason === "invalid_inputs") return "generator.error.invalid_inputs";
  if (reason === "worker_process_exited") return "generator.error.worker_process_exited";
  if (
    run?.status === "interrupted" ||
    reason === "worker_stopped" ||
    reason === "worker_lease_expired"
  )
    return "generator.error.worker_stopped";
  return "generator.error.unknown";
}
