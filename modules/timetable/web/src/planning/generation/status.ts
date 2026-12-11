import type { GenerationRunRead } from "@bod/api-client/types.gen";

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
  if (reason === "worker_stopped" || reason === "worker_lease_expired")
    return "generator.error.worker_stopped";
  return "generator.error.unknown";
}
