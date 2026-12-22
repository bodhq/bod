import type { SubstituteRecommendations, SubstitutionPreview } from "@bod/api-client";

import { zTimetableIssue } from "@bod/api-client/zod.gen";

import { findingTitleKey } from "../planning/analysis/findings";

export function rejectionSummary(result: SubstituteRecommendations) {
  const limits =
    result.stop_reason === "time_limit"
      ? "substitute.timeLimit"
      : result.stop_reason === "evaluation_limit"
        ? "substitute.evaluationLimit"
        : "commands.searchLimit";
  const reasons = Object.entries(result.rejection_counts ?? {})
    .filter(([, count]) => Number.isSafeInteger(count) && count > 0)
    .sort(([, a], [, b]) => b - a);
  return { limit: result.search_complete ? null : limits, reasons } as const;
}

export function rejectionTitle(code: string) {
  switch (code) {
    case "candidate_validation_failed":
      return "substitute.validationFailed";
    case "restricted_dependency":
      return "substitute.restrictedBlock";
    case "agenda_requires_correction":
      return "substitute.classbookBlock";
    case "agenda_conflict":
      return "substitute.agendaConflict";
    default: {
      const known = zTimetableIssue.shape.code.safeParse(code);
      return known.success ? findingTitleKey({ code: known.data }) : "analysis.otherFinding";
    }
  }
}

export function blockingReasons(preview: SubstitutionPreview) {
  const codes = new Set(preview.blocking_reasons ?? []);
  for (const impact of preview.agenda_impacts ?? []) {
    if (impact.blocking)
      codes.add(
        impact.disposition === "restricted"
          ? "restricted_dependency"
          : `agenda_${impact.disposition}`,
      );
  }
  if (!preview.can_apply) {
    for (const issue of preview.issues) if (issue.severity === "error") codes.add(issue.code);
  }
  return [...codes];
}

export function blockerDetails(
  preview: SubstitutionPreview,
  names: Record<string, Record<string, string>>,
) {
  const details = new Map<string, Set<string>>();
  for (const code of blockingReasons(preview)) details.set(code, new Set());
  for (const issue of preview.issues) {
    if (issue.severity !== "error") continue;
    const context = details.get(issue.code);
    if (!context) continue;
    const teacher = issue.teacher_id && names.users?.[issue.teacher_id];
    const room = issue.room_id && names.rooms?.[issue.room_id];
    if (teacher && (issue.code === "teacher_collision" || issue.code === "teacher_unavailable"))
      context.add(teacher);
    if (room && (issue.code === "room_collision" || issue.code === "room_unavailable"))
      context.add(room);
  }
  return [...details].map(
    ([code, labels]) =>
      ({
        code,
        title: rejectionTitle(code),
        labels: [...labels],
      }) as const,
  );
}
