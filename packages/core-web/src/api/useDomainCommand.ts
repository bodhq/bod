import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { request } from "../records/api";

interface Command {
  method?: "POST" | "PATCH" | "PUT";
  path: string;
  body: Record<string, unknown>;
}

// stejny obsah po nejiste odpovedi opakuje puvodni prikaz, nikoli novy zapis
export function useDomainCommand(scope: string) {
  const client = useQueryClient();
  const attempt = useRef<{ signature: string; id: string } | null>(null);
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ method = "POST", path, body }: Command) => {
      const signature = JSON.stringify([method, path, body]);
      if (attempt.current?.signature !== signature) {
        attempt.current = { signature, id: crypto.randomUUID() };
      }
      const result = await request<unknown>(method, path, {
        body: { ...body, command_id: attempt.current.id },
      });
      attempt.current = null;
      return result;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [scope] });
    },
  });
  return mutation;
}
