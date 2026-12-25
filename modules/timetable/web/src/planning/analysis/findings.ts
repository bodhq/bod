import type { PublicationContext, TimetableIssue } from "@bod/api-client/types.gen";

import { cs as analysisCs } from "../../i18n/planning/analysis";

export function findingTitleKey(issue: Pick<TimetableIssue, "code">) {
  const key = `analysis.${issue.code}`;
  return Object.hasOwn(analysisCs, key)
    ? (key as "analysis.otherFinding")
    : "analysis.otherFinding";
}

const preferenceCodes = new Set([
  "gaps",
  "late_end",
  "subject_distribution",
  "teacher_preference",
  "preferred_start",
  "home_room",
  "room_transfer",
  "room_preference",
  "teaching_time_preference",
]);

export function isPreferenceFinding(issue: TimetableIssue) {
  return (
    issue.severity !== "error" &&
    (preferenceCodes.has(issue.code) ||
      (issue.code === "office_distance" && (issue.violation_units ?? 0) > 0))
  );
}

export function combineStudentFindings(issues: TimetableIssue[]): TimetableIssue[] {
  const combined = new Map<string, TimetableIssue>();
  const result: TimetableIssue[] = [];
  for (const issue of issues) {
    if (!isPreferenceFinding(issue) || issue.teacher_id || !issue.student_ids?.length) {
      result.push(issue);
      continue;
    }
    const { student_ids, penalty, violation_units, ...identity } = issue;
    const key = JSON.stringify({
      ...identity,
      entry_ids: [...(identity.entry_ids ?? [])].sort(),
      teaching_assignment_ids: [...(identity.teaching_assignment_ids ?? [])].sort(),
    });
    const previous = combined.get(key);
    if (previous) {
      previous.student_ids = [...new Set([...(previous.student_ids ?? []), ...student_ids])];
      previous.penalty = (previous.penalty ?? 0) + (penalty ?? 0);
      previous.violation_units = (previous.violation_units ?? 0) + (violation_units ?? 0);
    } else {
      const copy = { ...issue, student_ids: [...student_ids] };
      combined.set(key, copy);
      result.push(copy);
    }
  }
  return result;
}

// identita nalezu zavisi na kontextu, nikoli na formulaci serverove zpravy
export function findingIdentity(code: string, context: TimetableIssue | PublicationContext) {
  return JSON.stringify([
    code,
    context.cycle_week_id ?? null,
    context.first_date ?? null,
    [...(context.student_ids ?? [])].sort(),
    context.teacher_id ?? null,
    context.room_id ?? null,
    [...(context.teaching_assignment_ids ?? [])].sort(),
    context.block_id ?? null,
    context.division_id ?? null,
    [...(context.entry_ids ?? [])].sort(),
    context.from_room_id ?? null,
    context.to_room_id ?? null,
    context.required_transfer_seconds ?? null,
    context.available_transfer_seconds ?? null,
  ]);
}

export function additionalFindings(
  issues: TimetableIssue[],
  publication: { reason: string; context: PublicationContext }[],
) {
  const known = new Set(
    publication.map((finding) => findingIdentity(finding.reason, finding.context)),
  );
  return issues.filter((issue) => !known.has(findingIdentity(issue.code, issue)));
}
