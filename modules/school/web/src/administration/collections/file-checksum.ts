import type {
  BodSchoolRegistryCollectionSnapshotsSnapshotRead as Snapshot,
  SupplementExport,
} from "@bod/api-client";

import { i18n } from "@bod/core";

// otisk se pocita z puvodnich bajtu, prevod z windows-1250 by zmenil obsah
export async function fileChecksum(file: Blob) {
  if (!globalThis.crypto?.subtle) throw new Error(i18n.t("school:report.unverifiableDownload"));
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function matchingExports(snapshot: Snapshot, hash: string) {
  const { number, revision, id } = snapshot;
  const matches: {
    key: string;
    number: number;
    revision: string;
    fileType?: SupplementExport["version"];
  }[] = [];
  if (snapshot.export_sha256 === hash) matches.push({ key: revision, number, revision });
  for (const file of snapshot.supplementary_exports ?? []) {
    if (file.sha256 === hash) {
      matches.push({
        key: `${id}:${revision}:${file.version}`,
        number,
        revision,
        fileType: file.version,
      });
    }
  }
  return matches;
}
