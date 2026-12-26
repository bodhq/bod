import { i18n } from "@bod/core";

// otisk se pocita z puvodnich bajtu, prevod z windows-1250 by zmenil obsah
export async function fileChecksum(file: Blob) {
  if (!globalThis.crypto?.subtle) throw new Error(i18n.t("school:report.unverifiableDownload"));
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
