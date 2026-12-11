import type { MediaFileRead } from "@bod/api-client";

import { apiClient } from "../api/client";
import { apiData } from "../api/result";

export const mediaAccept = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
].join(",");
export const validMediaFile = (file: File) =>
  file.size > 0 && file.size <= 25 * 1024 * 1024 && mediaAccept.split(",").includes(file.type);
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
