import type { PlanningCommand } from "@bod/api-client/types.gen";

import { useAuthStore, useTranslation } from "@bod/core";
import { useRef } from "react";

// stejny pokus po ztrate odpovedi musi zachovat i puvodni revizi a identifikator
export function usePlanningCommand() {
  const { t } = useTranslation("timetable");
  const attempts = useRef(new Map<string, PlanningCommand>());
  return async <T extends object, R>(
    operation: string,
    revision: string,
    payload: T,
    send: (body: T & PlanningCommand) => Promise<R>,
  ): Promise<R> => {
    const session = useAuthStore.getState().sessionVersion;
    if (!revision) throw new Error(t("commands.noRevision"));
    const key = JSON.stringify([session, operation, revision, payload]);
    let command = attempts.current.get(key);
    if (!command) {
      command = { command_id: crypto.randomUUID(), expected_revision: revision };
      attempts.current.set(key, command);
      if (attempts.current.size > 64)
        attempts.current.delete(attempts.current.keys().next().value ?? "");
    }
    const result = await send({ ...payload, ...command }).catch((error: unknown) => {
      if (error instanceof Error && "reason" in error && error.reason === "stale_revision") {
        throw Object.assign(new Error(t("commands.changed")), {
          cause: error,
          reason: error.reason,
        });
      }
      throw error;
    });
    if (session !== useAuthStore.getState().sessionVersion) throw new Error(t("commands.session"));
    return result;
  };
}
