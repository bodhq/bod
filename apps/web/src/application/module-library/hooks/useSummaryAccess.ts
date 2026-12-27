import type { SummaryAccess, SummaryDecision } from "@bod/api-client/types.gen";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { checkSummary, decideSummary } from "../api";
import { schoolCommunityQuery } from "../queries";

export function useSummaryAccess(
  target: Omit<SummaryDecision, "revoke">,
  session: number,
  access?: SummaryAccess | null,
) {
  const client = useQueryClient();
  const refresh = () =>
    client.invalidateQueries({ queryKey: schoolCommunityQuery(session).queryKey });
  const check = useMutation({
    mutationFn: (id: string) => checkSummary({ ...target, access_id: id }),
    gcTime: 0,
    retry: false,
    networkMode: "always",
    onError: refresh,
  });
  const decision = useMutation({
    mutationFn: () => decideSummary({ ...target, revoke: access?.id ?? null }),
    gcTime: 0,
    retry: false,
    networkMode: "always",
    onSettled: refresh,
  });
  useEffect(() => {
    if (!access) return;
    const timeout = window.setTimeout(
      () => {
        void client.invalidateQueries({ queryKey: schoolCommunityQuery(session).queryKey });
      },
      Math.max(0, Date.parse(access.expires_at) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [access, client, session]);
  return { check, decision };
}
