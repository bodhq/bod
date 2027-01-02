import { commandStatusApiV1OperationsCommandsCommandIdGet } from "@bod/api-client/sdk.gen";
import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useRef } from "react";

import { useAuthStore } from "../../auth/store";
import { i18n } from "../../i18n/runtime";
import { request } from "../../records/api";
import { isUncertainCommandError } from "../api-errors";
import { apiClient } from "../client";
import { apiData } from "../result";

export async function getCommandStatus(client: QueryClient, commandId: string, timeoutMs = 4000) {
  const session = useAuthStore.getState().sessionVersion;
  const receipt = await client
    .fetchQuery({
      queryKey: ["command-status", session, "core", commandId],
      queryFn: async ({ signal }) =>
        apiData(
          await commandStatusApiV1OperationsCommandsCommandIdGet({
            client: apiClient,
            path: { command_id: commandId },
            signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
            query: { namespace: "core" },
          }),
        ),
      staleTime: 0,
      gcTime: 0,
      retry: false,
      networkMode: "always",
    })
    .catch(() => undefined);
  if (
    session !== useAuthStore.getState().sessionVersion ||
    receipt?.command_id !== commandId ||
    receipt.namespace !== "core"
  )
    return;
  return receipt.status;
}

// prikaz, cekani na potvrzeni i navazujici zapis do cache patri stejne relaci
export function assertCommandSession(session: number) {
  if (session !== useAuthStore.getState().sessionVersion)
    throw Object.assign(new Error(i18n.t("command.sessionChanged")), { status: 409 });
}

export function useCommandSession() {
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  return useCallback(() => assertCommandSession(session), [session]);
}

interface SdkCommand {
  key: QueryKey;
  body: Record<string, unknown>;
  execute: (commandId: string) => Promise<unknown>;
  refresh?: (key: QueryKey) => boolean;
}

interface Command {
  method?: "POST" | "PATCH" | "PUT";
  path: string;
  body: Record<string, unknown>;
  refresh?: (key: QueryKey) => boolean;
}

// jeden odesilatel pro agendy se stejnym protokolem, kontrakt tela a odpovedi vlastni agenda
export function useCommandSender(scope: string, prefix = "") {
  const command = useDomainCommand(scope);
  const checkSession = useCommandSession();
  const send = async <T = unknown>(
    path: string,
    body: Command["body"] = {},
    method: Command["method"] = "POST",
  ) => {
    checkSession();
    const result = await command.mutateAsync({ path: prefix + path, body, method });
    checkSession();
    return result as T;
  };
  return { command, send };
}

// stejny obsah po nejiste odpovedi opakuje puvodni prikaz, nikoli novy zapis
export function useDomainCommand(scope: string) {
  const client = useQueryClient();
  const attempt = useRef<{ signature: string; id: string; uncertain?: boolean } | null>(null);
  const checkSession = useCommandSession();
  const mutation = useMutation({
    retry: false,
    mutationFn: async (input: Command | SdkCommand) => {
      checkSession();
      const signature = JSON.stringify(
        "execute" in input
          ? [scope, input.key, input.body]
          : [input.method ?? "POST", input.path, input.body],
      );
      if (attempt.current?.signature !== signature) {
        attempt.current = { signature, id: crypto.randomUUID() };
      }
      const current = attempt.current;
      let acknowledgement: "committed" | "unknown" | undefined;
      if (current.uncertain) {
        acknowledgement = await getCommandStatus(client, current.id);
        checkSession();
      }
      try {
        const result =
          "execute" in input
            ? await input.execute(current.id)
            : await request<unknown>(input.method ?? "POST", input.path, {
                body: { ...input.body, command_id: current.id },
              });
        checkSession();
        attempt.current = null;
        return result;
      } catch (error) {
        checkSession();
        current.uncertain = isUncertainCommandError(error);
        if (current.uncertain && error instanceof Error && acknowledgement)
          Object.assign(error, { commandStatus: acknowledgement });
        throw error;
      }
    },
    onSuccess: (_, { refresh }) => {
      if (refresh) {
        return client.invalidateQueries({
          queryKey: [scope],
          predicate: ({ queryKey }) => refresh(queryKey),
        });
      }
      void client.invalidateQueries({ queryKey: [scope] });
    },
  });
  return mutation;
}
