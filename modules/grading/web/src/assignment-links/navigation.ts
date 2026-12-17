export interface AssignmentSource {
  assignmentId: string;
  submissionId: string;
  attemptId: string;
}

const validId = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function assignmentSource(
  assignmentId: string,
  submissionId: string,
  attemptId: string,
): AssignmentSource | null {
  return [assignmentId, submissionId, attemptId].every(validId)
    ? { assignmentId, submissionId, attemptId }
    : null;
}

export function assignmentSourceUrl(source: AssignmentSource): string {
  const query = new URLSearchParams({
    assignment: source.assignmentId,
    submission: source.submissionId,
    attempt: source.attemptId,
  });
  return `/app/assignments?${query}`;
}

export function attemptGradebookUrl(
  source: AssignmentSource & { studentId: string; groupId: string; subjectId: string },
): string {
  const query = new URLSearchParams({
    area: "book",
    view: "all",
    student: source.studentId,
    group: source.groupId,
    subject: source.subjectId,
    sourceAssignment: source.assignmentId,
    sourceSubmission: source.submissionId,
    sourceAttempt: source.attemptId,
  });
  return `/app/grading?${query}`;
}
