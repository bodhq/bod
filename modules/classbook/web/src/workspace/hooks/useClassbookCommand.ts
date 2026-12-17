import type { ApiError } from "@bod/core";

import { useAuthStore, useDomainCommand, useTranslation, workspaceKey } from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

export { isUncertainCommandError as isUncertainClassbookError } from "@bod/core";

export function useClassbookCommand() {
  const command = useDomainCommand("classbook");
  const client = useQueryClient();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation("classbook");
  return async (payload: Parameters<typeof command.mutateAsync>[0]) => {
    const assertSession = () => {
      if (session !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("administration.sessionChanged")), { status: 409 });
    };
    assertSession();
    let result: unknown;
    try {
      result = await command.mutateAsync(payload);
    } catch (error) {
      const failure = error as ApiError;
      const messages = {
        classbook_delegation_interval_invalid: "administration.intervalInvalid",
        classbook_delegation_scope_empty: "administration.scopeEmpty",
        classbook_delegation_revoked: "administration.alreadyRevoked",
        classbook_snapshot_too_large: "snapshots.limit",
        classbook_lesson_already_linked: "administration.alreadyLinked",
        classbook_extra_lesson_already_linked: "administration.alreadyLinked",
        classbook_extra_lesson_unavailable: "linking.emptyHint",
        classbook_extra_lesson_mismatch: "administration.lessonMismatch",
        classbook_participants_mismatch: "administration.participantsMismatch",
        stale_record: "administration.conflict",
      } as const;
      const key =
        failure.reason && Object.hasOwn(messages, failure.reason)
          ? messages[failure.reason as keyof typeof messages]
          : failure.code === "RESOURCE_CONFLICT"
            ? "administration.conflict"
            : failure.code === "VALIDATION_ERROR"
              ? "administration.invalidCommand"
              : null;
      if (!key) throw error;
      throw Object.assign(new Error(t(key), { cause: error }), {
        code: failure.code,
        reason: failure.reason,
        context: failure.context,
        status: failure.status,
      });
    }
    assertSession();
    void client.invalidateQueries({ queryKey: workspaceKey });
    return result;
  };
}
