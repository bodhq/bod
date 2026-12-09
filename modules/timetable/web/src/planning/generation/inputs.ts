import type { VersionOverview } from "@bod/api-client/types.gen";

export type GenerationInputProblem = {
  kind: "cycle" | "assignments" | "slots" | "loads" | "excess";
  step: "cycle" | "teaching" | "setup" | "versions";
  assignmentId?: string;
  weekIds?: string[];
};

// vybrana cast zahrnuje i dalsi cleny soubeznych bloku; server provede uplnou validaci
export function generationInputProblems(
  overview: VersionOverview | undefined,
  mode: string,
  assignmentIds?: readonly string[],
): GenerationInputProblem[] {
  if (!overview) return [];
  const problems: GenerationInputProblem[] = [];
  if (!overview.cycle_weeks.length) problems.push({ kind: "cycle", step: "cycle" });
  if (!overview.assignments.length) problems.push({ kind: "assignments", step: "teaching" });
  if (!overview.time_slots.length) problems.push({ kind: "slots", step: "setup" });
  const workloads = new Map(
    overview.workloads.map((row) => [`${row.teaching_assignment_id}:${row.cycle_week_id}`, row]),
  );
  for (const assignment of overview.assignments) {
    if (assignmentIds && !assignmentIds.includes(assignment.teaching_assignment_id)) continue;
    const missing: string[] = [],
      excess: string[] = [];
    for (const week of overview.cycle_weeks) {
      const load = workloads.get(`${assignment.teaching_assignment_id}:${week.id}`);
      if (load?.required_periods == null) missing.push(week.id);
      if (mode === "fill" && load?.remaining_periods != null && load.remaining_periods < 0)
        excess.push(week.id);
    }
    if (missing.length)
      problems.push({
        kind: "loads",
        step: "teaching",
        assignmentId: assignment.teaching_assignment_id,
        weekIds: missing,
      });
    if (excess.length)
      problems.push({
        kind: "excess",
        step: "versions",
        assignmentId: assignment.teaching_assignment_id,
        weekIds: excess,
      });
  }
  return problems;
}
