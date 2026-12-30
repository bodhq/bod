import type { ComponentType } from "react";

declare module "@bod/core" {
  interface ModuleExtensions {
    "assignments.grade-detail": ComponentType<{ id: string; onClose: () => void }>;
    "assignments.attempt-grading": ComponentType<AttemptGradingProps>;
  }
}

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
