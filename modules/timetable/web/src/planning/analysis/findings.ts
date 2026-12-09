import type { TimetableIssue } from "@bod/api-client/types.gen";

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
    if (
      !isPreferenceFinding(issue) ||
      !["gaps", "late_end"].includes(issue.code) ||
      issue.teacher_id ||
      !issue.student_ids?.length
    ) {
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
