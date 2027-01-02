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
