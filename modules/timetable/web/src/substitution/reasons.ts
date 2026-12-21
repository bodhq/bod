import type { SubstituteRecommendations, SubstitutionPreview } from "@bod/api-client";

import { zTimetableIssue } from "@bod/api-client/zod.gen";

import { findingTitleKey } from "../planning/analysis/findings";

// starsi verze API vraci jen pocet vyhodnocenych moznosti
type SearchResult = SubstituteRecommendations & {
  rejection_counts?: Record<string, number>;
  stop_reason?: string | null;
};

export function rejectionSummary(result: SearchResult) {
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

export function blockingReasons(preview: SubstitutionPreview & { blocking_reasons?: string[] }) {
  return preview.blocking_reasons ?? [];
}

export function additionalBlockers(preview: SubstitutionPreview) {
  // podrobnosti o kolizich a dopadech uz ukazuje nahled u prislusne hodiny
  const shown = new Set<string>(
    preview.issues.filter((item) => item.severity === "error").map((item) => item.code),
  );
  for (const impact of preview.agenda_impacts ?? []) {
    if (impact.blocking)
      shown.add(
        impact.disposition === "restricted"
          ? "restricted_dependency"
          : `agenda_${impact.disposition}`,
      );
  }
  return [
    ...new Set(
      blockingReasons(preview)
        .filter((code) => !shown.has(code))
        .map(rejectionTitle),
    ),
  ];
}
