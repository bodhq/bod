import type { AbsenceExcuseRequestsRead, AbsenceNotice, CloseNotice } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import { localizedApiError, useCommandSender, useTranslation } from "@bod/core";

export function useNoticeActions() {
  const { command, send: execute } = useCommandSender("module-records");
  const { t } = useTranslation("classbook");
  const send = async (path: string, body: Record<string, unknown>) => {
    try {
      return await execute<AbsenceExcuseRequestsRead>(path, body);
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
      throw localizedApiError(failure, t(key));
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
