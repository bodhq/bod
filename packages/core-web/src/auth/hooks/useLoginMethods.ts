import { useQuery } from "@tanstack/react-query";

import { methodsApi } from "../methods-api";

export function useLoginMethods() {
  const { data } = useQuery({
    queryKey: ["auth", "methods"],
    queryFn: ({ signal }) => methodsApi.methods(signal),
    retry: false,
  });
  const primary = !!data && data.origin === window.location.origin;
  return {
    available: !!data,
    passkey: primary && window.isSecureContext && !!window.PublicKeyCredential,
    school: primary && data.school,
    email: primary && data.email,
  };
}
