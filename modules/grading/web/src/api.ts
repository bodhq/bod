import type {
  CreateGrade,
  GradeCorrection,
  GradeHistoryRead,
  RevisionCommand,
  WithdrawGrade,
} from "@bod/api-client";

import { useDomainCommand, usePagedCollection } from "@bod/core";
export const useGradeHistory = (id: string, enabled = true) =>
  usePagedCollection<GradeHistoryRead>(
    "grading",
    `/api/v1/grading/grades/${id}/history`,
    {},
    enabled,
  );
export function useGradeActions() {
  const command = useDomainCommand("grading");
  return {
    ...command,
    create: (body: Omit<CreateGrade, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/grading/grades", body }),
    correct: (id: string, body: Omit<GradeCorrection, "command_id">) =>
      command.mutateAsync({ method: "PATCH", path: `/api/v1/grading/grades/${id}`, body }),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/grading/grades/${id}/publish`, body }),
    withdraw: (id: string, body: Omit<WithdrawGrade, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/grading/grades/${id}/withdraw`, body }),
  };
}
