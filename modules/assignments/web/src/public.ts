export interface AttemptGradingProps {
  assignmentId: string;
  submissionId: string;
  assignmentTitle: string;
  attemptId: string;
  studentId: string;
  groupId: string;
  subjectId: string;
  gradeIds: string[];
  onEditingChange: (editing: boolean) => void;
}
