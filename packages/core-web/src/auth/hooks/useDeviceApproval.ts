import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef } from "react";

import { methodsApi } from "../methods-api";

// jedno cekani na jedno zobrazeni kodu. ticket nepatri do klice dotazu.
export function useDeviceApproval(ticket: string, disabled: boolean, finish: () => void) {
  const id = useId();
  const submitted = useRef(false);
  const status = useQuery({
    queryKey: ["auth", "device-approval", id],
    queryFn: ({ signal }) => methodsApi.deviceApproved(ticket, signal),
    enabled: !disabled,
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => (query.state.data === true || query.state.error ? false : 2500),
  });

  useEffect(() => {
    if (disabled || submitted.current || status.data !== true) return;
    submitted.current = true;
    finish();
  }, [disabled, finish, status.data]);

  return status.isError;
}
