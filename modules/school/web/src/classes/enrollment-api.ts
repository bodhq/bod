import type {
  EnrollmentTransferConfirm,
  EnrollmentTransferPreview,
  EnrollmentTransferPreviewRequest,
  EnrollmentTransferResult,
  UnassignedStudentRead,
} from "@bod/api-client";

import { collectPages, request, useDomainCommand, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export const useUnassignedStudents = (year: string, onDate: string) =>
  useQuery({
    queryKey: [...workspaceKey, "unassigned-students", year, onDate],
    enabled: !!year && !!onDate,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<UnassignedStudentRead[]>("GET", "/api/v1/school/unassigned-students", {
            signal,
            query: { school_year_id: year, on_date: onDate, offset, limit },
          }),
        signal,
      ),
  });
export const previewEnrollments = (body: EnrollmentTransferPreviewRequest) =>
  request<EnrollmentTransferPreview>("POST", "/api/v1/school/class-enrollments/bulk-preview", {
    body,
  });
export function useEnrollmentCommand() {
  const command = useDomainCommand("module-records");
  return {
    ...command,
    confirm: (body: Omit<EnrollmentTransferConfirm, "command_id">) =>
      command.mutateAsync({
        path: "/api/v1/school/class-enrollments/bulk-confirm",
        body,
      }) as Promise<EnrollmentTransferResult>,
  };
}
