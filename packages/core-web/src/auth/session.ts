import type { QueryClient } from "@tanstack/react-query";
import type { ApiRequestOptions } from "../api/client";
import type { User } from "./api";

import { isUnauthenticated } from "../api/api-errors";
import { i18n as moduleI18n } from "../i18n/runtime";
import { getMe, getSessions, revokeSession } from "./api";
import { hasSameAuthContext, useAuthStore } from "./store";

export async function replaceAuthUser(
  queryClient: QueryClient,
  user: User | null,
  expectedVersion: number,
): Promise<boolean> {
  if (useAuthStore.getState().sessionVersion !== expectedVersion) return false;
  await queryClient.cancelQueries();
  if (useAuthStore.getState().sessionVersion !== expectedVersion) return false;
  queryClient.clear();
  useAuthStore.getState().setSessionUser(user);
  return true;
}

export async function refreshAuthUser(
  queryClient: QueryClient,
  options?: Pick<ApiRequestOptions, "signal"> & { passive?: boolean },
): Promise<{ user: User | null; applied: boolean }> {
  const snapshot = useAuthStore.getState();
  const currentResult = () => ({ user: useAuthStore.getState().user, applied: false });
  try {
    options?.signal?.throwIfAborted();
    const user = await queryClient.fetchQuery({
      queryKey: ["auth", "me", snapshot.sessionVersion],
      staleTime: 0,
      gcTime: 0,
      retry: false,
      networkMode: "always",
      queryFn: async ({ signal }) => {
        try {
          // sdileny dotaz muze potrebovat i dalsi obrazovka po odpojeni volajiciho
          return await getMe({
            signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
            ...(options?.passive && { headers: { "X-Session-Refresh": "skip" } }),
          });
        } catch (error) {
          // o ukonceni relace rozhoduje az kontrola verze po dokonceni dotazu
          if (isUnauthenticated(error)) return null;
          throw error;
        }
      },
    });
    if (options?.signal?.aborted) throw options.signal.reason;
    const current = useAuthStore.getState();
    if (current.sessionVersion !== snapshot.sessionVersion || current.user !== snapshot.user) {
      return currentResult();
    }
    if (!user || !hasSameAuthContext(snapshot.user, user)) {
      const applied = await replaceAuthUser(queryClient, user, snapshot.sessionVersion);
      return { user: useAuthStore.getState().user, applied };
    }
    current.setUser(user);
    return { user, applied: true };
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    if (useAuthStore.getState().sessionVersion !== snapshot.sessionVersion) return currentResult();
    throw error;
  }
}

export async function revokeSessionsInOrder(
  sessionIds: string[],
  expectedVersion: number,
): Promise<{ currentRevoked: boolean }> {
  const ids = [...new Set(sessionIds)];
  if (!ids.length) return { currentRevoked: false };
  const assertCurrent = () => {
    if (useAuthStore.getState().sessionVersion !== expectedVersion) {
      throw new DOMException(moduleI18n.t("core:copy.theSignedInSessionChanged"), "AbortError");
    }
  };
  assertCurrent();
  // Read the current flag from the server instead of guessing from a stale selection.
  const sessions = await getSessions();
  assertCurrent();
  const current = sessions.find((session) => session.is_current);
  if (!current) throw new Error(moduleI18n.t("core:copy.couldNotIdentifyTheCurrentDeviceRefresh"));
  const results = await Promise.allSettled(
    ids.filter((id) => id !== current.id).map((id) => revokeSession(id)),
  );
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (failure) throw failure.reason;
  assertCurrent();
  const currentRevoked = ids.includes(current.id);
  if (currentRevoked) await revokeSession(current.id);
  return { currentRevoked };
}
