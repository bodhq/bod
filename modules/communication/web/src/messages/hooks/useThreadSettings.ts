import type { ThreadUpdate } from "@bod/api-client";

import {
  getThreadApiV1CommunicationThreadsRootIdGet,
  updateThreadApiV1CommunicationThreadsRootIdPut,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useReadingFocus } from "./useReadingFocus";

export type ThreadAlerts = "all" | "default" | "muted";

export function useThreadSettings(conversationId: string, rootId: string, through: number) {
  const client = useQueryClient();
  const focused = useReadingFocus();
  const queryKey = ["communication", "thread-settings", rootId, conversationId] as const;
  const path = { root_id: rootId };
  const settings = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      apiData(
        await getThreadApiV1CommunicationThreadsRootIdGet({ client: apiClient, path, signal }),
      ),
  });
  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: async (body: ThreadUpdate) =>
      apiData(
        await updateThreadApiV1CommunicationThreadsRootIdPut({ client: apiClient, path, body }),
      ),
    onSuccess: async (updated, body) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, updated);
      if (!body.through_sequence) return;
      void client.invalidateQueries({
        queryKey: ["communication", "thread-root", rootId, conversationId],
      });
      void client.invalidateQueries({ queryKey: ["communication", "messages", conversationId] });
      void client.invalidateQueries({
        queryKey: ["communication", "conversation", conversationId],
      });
      void client.invalidateQueries({
        queryKey: ["communication", "/api/v1/communication/conversations"],
      });
    },
  });
  const current = settings.data;
  const busy = settings.isFetching || isPending;
  const failure = settings.error ?? error;
  useEffect(() => {
    if (!current || !focused || busy || failure || through <= current.through_sequence) return;
    mutate({
      command_id: crypto.randomUUID(),
      expected_revision: current.revision,
      through_sequence: through,
    });
  }, [busy, current, failure, focused, mutate, through]);

  function change(alerts: ThreadAlerts) {
    if (!current || busy) return;
    mutate({
      command_id: crypto.randomUUID(),
      expected_revision: current.revision,
      following: alerts === "all",
      muted: alerts === "muted",
    });
  }
  return {
    current,
    busy,
    change,
    error: failure,
    refresh: async () => {
      await settings.refetch();
      reset();
    },
  };
}
