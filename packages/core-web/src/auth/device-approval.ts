import { zDeviceApprovalWritable } from "@bod/api-client/zod.gen";

import { authPaths } from "./routes";

// do odkazu patri jen kratky kod. ticket zustava v puvodnim prohlizeci.
export function deviceApprovalUrl(code: string) {
  const url = new URL(authPaths.security, window.location.origin);
  url.hash = new URLSearchParams({ device: code }).toString();
  return url.href;
}

export function readDeviceCode(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  if (params.size !== 1) return;
  return zDeviceApprovalWritable.shape.code.safeParse(params.get("device")).data;
}
