import type { LoginGrant } from "@bod/api-client";

import { browserSupportsWebAuthnAutofill, WebAuthnAbortService } from "@simplewebauthn/browser";
import { useEffect } from "react";

import { methodsApi } from "../methods-api";

export function usePasskeyAutofill(enabled: boolean, accept: (grant: LoginGrant) => void) {
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function offer() {
      if (signal.aborted || document.hidden) return;
      try {
        if (!(await browserSupportsWebAuthnAutofill()) || signal.aborted) return;
        const grant = await methodsApi.passkey(signal);
        if (!signal.aborted) accept(grant);
      } catch {
        // prohlizec muze tichou nabidku odmitnout, tlacitko zustava dostupne
      }
    }
    function refresh() {
      clearTimeout(timer);
      if (signal.aborted) return;
      WebAuthnAbortService.cancelCeremony();
      if (document.hidden) return;
      void offer();
      // vyzva ma platnost tri minuty
      timer = setTimeout(refresh, 150000);
    }
    void offer();
    timer = setTimeout(refresh, 150000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      WebAuthnAbortService.cancelCeremony();
    };
  }, [enabled, accept]);
}
