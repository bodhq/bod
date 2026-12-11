import type { PublicationIssue, TimetableIssue } from "@bod/api-client/types.gen";

import { analysisCs } from "../analysis/messages";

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
