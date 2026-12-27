import type {
  EnrollmentTransferConfirm,
  EnrollmentTransferPreview,
  EnrollmentTransferPreviewRequest,
  EnrollmentTransferResult,
} from "@bod/api-client";

import { request, useDomainCommand } from "@bod/core";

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
