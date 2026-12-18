import type {
  RevisionCommand,
  RoomBatch,
  RoomImpact,
  TimeSelection,
  TransferTimeWrite,
} from "@bod/api-client/types.gen";

import {
  detailApiV1RoomsTransferTimesFromRoomIdToRoomIdGet,
  listingApiV1RoomsTransferTimesGet,
  removeApiV1RoomsTransferTimesFromRoomIdToRoomIdRemovePost,
  saveApiV1RoomsTransferTimesFromRoomIdToRoomIdPut,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  request,
  useAuthStore,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

export const transferTimeKey = [...workspaceKey, "room-transfer-times"];
export const transferTimeApi = {
  list: (origin: string, signal?: AbortSignal) =>
    collectPages(
      async (offset, limit) =>
        apiData(
          await listingApiV1RoomsTransferTimesGet({
            client: apiClient,
            signal,
            query: { from_room_id: origin, offset, limit },
          }),
        ),
      signal,
    ),
  detail: async (from: string, to: string, signal?: AbortSignal) =>
    apiData(
      await detailApiV1RoomsTransferTimesFromRoomIdToRoomIdGet({
        client: apiClient,
        path: { from_room_id: from, to_room_id: to },
        signal,
      }),
    ),
  save: async (from: string, to: string, body: TransferTimeWrite) =>
    apiData(
      await saveApiV1RoomsTransferTimesFromRoomIdToRoomIdPut({
        client: apiClient,
        path: { from_room_id: from, to_room_id: to },
        body,
      }),
    ),
  remove: async (from: string, to: string, body: RevisionCommand) =>
    apiData(
      await removeApiV1RoomsTransferTimesFromRoomIdToRoomIdRemovePost({
        client: apiClient,
        path: { from_room_id: from, to_room_id: to },
        body,
      }),
    ),
};

export type TimeChange = { remove: true } | { remove: false; seconds: number; source: string };

export function transferTimeDetail(from: string, to: string) {
  return queryOptions({
    queryKey: [...transferTimeKey, "detail", from, to],
    queryFn: ({ signal }) => transferTimeApi.detail(from, to, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useTravelBatch(
  from: string,
  targets: string[],
  seconds: number,
  source: string,
  enabled: boolean,
) {
  const { t } = useTranslation("rooms");
  const command = useDomainCommand("module-records");
  const selection: TimeSelection = {
    changes: targets.map((to) => ({ from_room_id: from, to_room_id: to, seconds, source })),
  };
  const plan = useQuery({
    queryKey: [...transferTimeKey, "impact", selection],
    enabled: enabled && targets.length <= 500,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const preview = await request<RoomImpact>("POST", "/api/v1/rooms/transfer-times/preview", {
        body: selection,
        signal,
      });
      // po nahledu znovu overime, ze neprepiseme uz zmereny smer; dalsi zmeny zachyti revize
      const known = await transferTimeApi.list(from, signal);
      const conflict = known.find((item) => item.known && targets.includes(item.to_room_id));
      return { preview, conflict: conflict?.to_room_id };
    },
  });
  const ready =
    !!plan.data?.preview.confirmation_available &&
    !plan.data.conflict &&
    !plan.isFetching &&
    !plan.error &&
    enabled;
  return {
    plan,
    ready,
    apply: async () => {
      if (!ready || !plan.data) throw new Error(t("routes.reviewAgain"));
      const body: Omit<RoomBatch, "command_id"> = {
        selection,
        expected_revision: plan.data.preview.preview_revision,
      };
      const result = (await command.mutateAsync({
        path: "/api/v1/rooms/transfer-times/confirm",
        body,
      })) as RoomImpact;
      return { saved: result.changes.length, skipped: targets.length - result.changes.length };
    },
  };
}

export function useTransferTimeCommand() {
  const { t } = useTranslation("rooms");
  const client = useQueryClient();
  const [session] = useState(() => useAuthStore.getState().sessionVersion);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const check = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("verified.sessionChanged"));
  };
  const command = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    mutationFn: async ({
      from,
      to,
      change,
      revision,
    }: {
      from: string;
      to: string;
      change: TimeChange;
      revision: string;
    }) => {
      check();
      const key = JSON.stringify({ from, to, change, revision });
      if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
      const body = { command_id: pending.current.id, expected_revision: revision };
      if (change.remove) await transferTimeApi.remove(from, to, body);
      else
        await transferTimeApi.save(from, to, {
          ...body,
          seconds: change.seconds,
          source: change.source,
        });
      check();
      pending.current = null;
      void client.invalidateQueries({ queryKey: workspaceKey, refetchType: "none" });
      await client.invalidateQueries({ queryKey: [...transferTimeKey, from] });
      return { saved: 1, skipped: 0 };
    },
  });
  return {
    submit: (from: string, to: string, change: TimeChange, revision: string) =>
      command.mutateAsync({ from, to, change, revision }),
  };
}
