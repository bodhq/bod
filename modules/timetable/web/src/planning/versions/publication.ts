import type { PublicationIssue, TimetableIssue } from "@bod/api-client/types.gen";

import { cs as analysisCs } from "../../i18n/planning/analysis";

const preparationTitles = {
  version_not_draft: "publication.reason.version_not_draft",
  validity_start: "publication.reason.validity_start",
  validity_end: "publication.reason.validity_end",
  version_overlap: "publication.reason.version_overlap",
  cycle_incomplete: "publication.reason.cycle_incomplete",
  calendar_incomplete: "publication.reason.calendar_incomplete",
  calendar_cycle: "publication.reason.calendar_cycle",
  assignments_missing: "publication.reason.assignments_missing",
  teacher_invalid: "publication.reason.teacher_invalid",
  entry_resource: "publication.reason.entry_resource",
  assignment_school_year: "publication.reason.assignment_school_year",
} as const;

type AnalysisIssueKey =
  | Extract<keyof typeof analysisCs, `analysis.${PublicationIssue["reason"]}`>
  | "analysis.otherFinding";

export function publicationTitle(reason: PublicationIssue["reason"]) {
  if (Object.hasOwn(preparationTitles, reason))
    return preparationTitles[reason as keyof typeof preparationTitles];
  const key = `analysis.${reason}`;
  return key in analysisCs ? (key as AnalysisIssueKey) : "analysis.otherFinding";
}

export type ReviewFinding =
  | { source: "publication"; issue: PublicationIssue }
  | { source: "diagnostic"; issue: TimetableIssue };

export function splitPublicationIssues(issues: PublicationIssue[], entries: Set<string>) {
  const overlap = issues.some((issue) => issue.reason === "version_overlap");
  const blockers: PublicationIssue[] = [];
  const conflicts: PublicationIssue[] = [];
  for (const issue of issues) {
    if (issue.reason === "version_overlap") continue;
    const ids = issue.context.entry_ids ?? [];
    // bez jednoznacne dvojice hodin nechame nalez mezi chybami navrhu
    if (
      overlap &&
      issue.reason.endsWith("_collision") &&
      ids.length === 2 &&
      ids.filter((id) => entries.has(id)).length === 1
    ) {
      conflicts.push(issue);
    } else blockers.push(issue);
  }
  return { overlap, blockers, conflicts };
}

export function publicationGroups(issues: PublicationIssue[], diagnostics: TimetableIssue[] = []) {
  const groups = new Map<PublicationIssue["reason"], ReviewFinding[]>();
  const add = (reason: PublicationIssue["reason"], finding: ReviewFinding) => {
    const group = groups.get(reason) ?? [];
    group.push(finding);
    groups.set(reason, group);
  };
  for (const issue of issues) add(issue.reason, { source: "publication", issue });
  for (const issue of diagnostics) add(issue.code, { source: "diagnostic", issue });
  return [...groups].map(([reason, findings]) => ({ reason, findings }));
}
