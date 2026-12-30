import type {
  CreateGrade,
  GradeCorrection,
  GradeHistoryRead,
  GradeRead,
  RevisionCommand,
  WithdrawGrade,
} from "@bod/api-client";

import { useCollectionSeries, useDomainCommand } from "@bod/core";

export const useGradeHistory = (id: string, enabled = true) =>
  useCollectionSeries<GradeHistoryRead>(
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
      command.mutateAsync({ path: "/api/v1/grading/grades", body }) as Promise<GradeRead>,
    correct: (id: string, body: Omit<GradeCorrection, "command_id">) =>
      command.mutateAsync({ method: "PATCH", path: `/api/v1/grading/grades/${id}`, body }),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">, refresh = true) =>
      command.mutateAsync({
        path: `/api/v1/grading/grades/${id}/publish`,
        body,
        refresh: refresh ? undefined : () => false,
      }),
    withdraw: (id: string, body: Omit<WithdrawGrade, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/grading/grades/${id}/withdraw`, body }),
  };
}
