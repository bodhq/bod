import type {
  ClassAllocationConfirm,
  ClassAllocationInput,
  ClassAllocationResult,
} from "@bod/api-client";
import type { ApiError } from "@bod/core";

import { classAllocationPreviewApiV1SchoolClassAllocationPreviewPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, useAuthStore, useDomainCommand, useTranslation } from "@bod/core";
import { useRef } from "react";

export const previewAllocation = async (body: ClassAllocationInput) =>
  apiData(
    await classAllocationPreviewApiV1SchoolClassAllocationPreviewPost({ client: apiClient, body }),
  );
export function useAllocationCommand() {
  const command = useDomainCommand("module-records");
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation("school");
  return async (body: Omit<ClassAllocationConfirm, "command_id">) => {
    const check = () => {
      if (session !== useAuthStore.getState().sessionVersion)
        throw new Error(t("allocation.sessionChanged"));
    };
    check();
    try {
      const result = await command.mutateAsync({
        path: "/api/v1/school/class-allocation-confirm",
        body,
      });
      check();
      return result as ClassAllocationResult;
    } catch (error) {
      const failure = error as ApiError;
      const key =
        failure.code === "RESOURCE_CONFLICT"
          ? "allocation.stale"
          : failure.code === "VALIDATION_ERROR"
            ? "allocation.invalid"
            : null;
      if (!key) throw error;
      throw Object.assign(new Error(t(key), { cause: error }), {
        code: failure.code,
        reason: failure.reason,
        context: failure.context,
        status: failure.status,
      });
    }
  };
}
