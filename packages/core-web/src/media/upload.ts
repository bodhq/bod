import type { MediaFileRead } from "@bod/api-client";

import { apiClient } from "../api/client";
import { apiData } from "../api/result";

export const mediaFormats = new Map([
  ["application/pdf", "PDF"],
  ["image/png", "PNG"],
  ["image/jpeg", "JPEG"],
  ["text/plain", "TXT"],
  ["text/csv", "CSV"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "DOCX"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "XLSX"],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "PPTX"],
]);
export const mediaAccept = [...mediaFormats.keys()].join(",");
export const isMediaImage = (type: string) => type === "image/png" || type === "image/jpeg";
export const mediaPath = (id: string) => `/api/v1/media/files/${encodeURIComponent(id)}`;
export const mediaSizeLimit = 25 * 1024 ** 2;
export const validMediaFile = (file: File) =>
  file.size > 0 && file.size <= mediaSizeLimit && mediaFormats.has(file.type);
export const mediaFileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

export function selectMediaFiles(files: File[], incoming: File[], limit = 20) {
  const unique = new Map(files.map((file) => [mediaFileKey(file), file]));
  const rejected: File[] = [];
  for (const file of incoming) {
    const key = mediaFileKey(file);
    if (!validMediaFile(file)) rejected.push(file);
    else if (!unique.has(key)) {
      if (unique.size < limit) unique.set(key, file);
      else rejected.push(file);
    }
  }
  return { files: [...unique.values()], rejected };
}

export function appendMediaFiles(files: File[], incoming: File[], limit: number) {
  const result = selectMediaFiles(files, incoming, limit);
  return result.rejected.length ? null : result.files;
}

export async function uploadMediaFile(file: File, commandId: string): Promise<MediaFileRead> {
  return apiData(
    await apiClient.post<Record<201, MediaFileRead>>({
      url: "/api/v1/media/uploads",
      body: file,
      bodySerializer: (body) => body as BodyInit,
      headers: {
        "Content-Type": file.type,
        "X-Command-Id": commandId,
        "X-Filename": encodeURIComponent(file.name),
      },
    }),
  );
}
