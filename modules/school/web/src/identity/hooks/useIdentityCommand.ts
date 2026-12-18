import { useAuthStore, useTranslation, workspaceKey } from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

export function useIdentityCommand() {
  const cache = useQueryClient();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const previous = useRef<{ fingerprint: string; id: string } | null>(null);
  const { t } = useTranslation("school");
  const mutation = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    mutationFn: async (run: () => Promise<unknown>) => {
      const current = () => session === useAuthStore.getState().sessionVersion;
      if (!current()) throw new Error(t("correction.refresh"));
      await run();
      if (!current()) throw new Error(t("correction.refresh"));
      previous.current = null;
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: workspaceKey });
    },
  });
  // pri opakovani po ztrate odpovedi pouzijeme stejne id, hodnotu neukladame do klice dotazu
  function send<T extends object>(
    body: T,
    submit: (command: T & { command_id: string }) => Promise<unknown>,
    done?: () => void,
  ) {
    mutation.mutate(
      async () => {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(JSON.stringify(body)),
        );
        const fingerprint = Array.from(new Uint8Array(digest)).join("-");
        if (previous.current?.fingerprint !== fingerprint)
          previous.current = { fingerprint, id: crypto.randomUUID() };
        if (session !== useAuthStore.getState().sessionVersion)
          throw new Error(t("correction.refresh"));
        await submit({ ...body, command_id: previous.current.id });
      },
      {
        onSuccess: () => {
          mutation.reset();
          done?.();
        },
      },
    );
  }
  return { ...mutation, send };
}
