import type { AbsenceExcuseRequestsRead, AbsenceNotice, CloseNotice } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import { useAuthStore, useDomainCommand, useTranslation } from "@bod/core";
import { useRef } from "react";

export function useNoticeActions() {
  const command = useDomainCommand("module-records");
  const { t } = useTranslation("classbook");
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const send = async (path: string, body: Record<string, unknown>) => {
    const check = () => {
      if (session !== useAuthStore.getState().sessionVersion)
        throw new Error(t("administration.sessionChanged"));
    };
    check();
    try {
      const result = await command.mutateAsync({ path, body });
      check();
      return result as AbsenceExcuseRequestsRead;
    } catch (error) {
      const failure = error as ApiError;
      const key =
        failure.reason === "absence_notice_overlap"
          ? "notice.overlap"
          : failure.reason === "stale_record"
            ? "notice.stale"
            : failure.code === "AUTH_FORBIDDEN"
              ? "notice.accessDenied"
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
  return {
    ...command,
    announce: (body: Omit<AbsenceNotice, "command_id">) =>
      send("/api/v1/classbook/absence-notices", body),
    close: (id: string, body: Omit<CloseNotice, "command_id">) =>
      send(`/api/v1/classbook/absence-notices/${id}/close`, body),
  };
}
