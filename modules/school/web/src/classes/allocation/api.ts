import type {
  ClassAllocationConfirm,
  ClassAllocationInput,
  ClassAllocationResult,
} from "@bod/api-client";
import type { ApiError } from "@bod/core";

import { classAllocationPreviewApiV1SchoolClassAllocationPreviewPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, localizedApiError, useCommandSender, useTranslation } from "@bod/core";

export const previewAllocation = async (body: ClassAllocationInput) =>
  apiData(
    await classAllocationPreviewApiV1SchoolClassAllocationPreviewPost({ client: apiClient, body }),
  );

export function useAllocationCommand() {
  const { send } = useCommandSender("module-records");
  const { t } = useTranslation("school");
  return async (body: Omit<ClassAllocationConfirm, "command_id">) => {
    try {
      return await send<ClassAllocationResult>("/api/v1/school/class-allocation-confirm", body);
    } catch (error) {
      const failure = error as ApiError;
      const key =
        failure.code === "RESOURCE_CONFLICT"
          ? "allocation.stale"
          : failure.code === "VALIDATION_ERROR"
            ? "allocation.invalid"
            : null;
      if (!key) throw error;
      throw localizedApiError(failure, t(key));
    }
  };
}
