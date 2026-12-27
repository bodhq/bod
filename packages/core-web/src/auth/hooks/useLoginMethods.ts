import { useQuery } from "@tanstack/react-query";

import { methodsApi } from "../methods-api";

export function useLoginMethods(enabled = true) {
  const { data, isPending, isPaused } = useQuery({
    enabled,
    queryKey: ["auth", "methods"],
    meta: { publicEndpoint: true },
    queryFn: ({ signal }) => methodsApi.methods(signal),
    retry: false,
  });
  const primary = !!data && data.origin === window.location.origin;
  const supported = window.isSecureContext && !!window.PublicKeyCredential;
  const loading = isPending && !isPaused;
  return {
    loading,
    loadingPasskey: loading && supported,
    available: !!data,
    passkey: primary && supported,
    school: primary && data.school,
    email: primary && data.email,
  };
}
