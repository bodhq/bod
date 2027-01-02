import type { MediaFileRead } from "@bod/api-client";

import { attachmentFormats } from "@bod/api-client/media-formats.gen";

import { apiClient } from "../api/client";
import { apiData } from "../api/result";

type Format = (typeof attachmentFormats)[number];
const byExtension = new Map<string, Format>();
const byType = new Map<string, Format>();
for (const format of attachmentFormats) {
  byType.set(format.type, format);
  for (const extension of format.extensions) byExtension.set(extension, format);
}

function accept(formats: readonly Format[]) {
  return formats
    .flatMap(({ type, extensions }) => [type, ...extensions.map((extension) => `.${extension}`)])
    .join(",");
}

// prohlizece uvadeji u stejne pripony ruzne MIME typy nebo prazdnou hodnotu
function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function mediaType(file: File) {
  return byExtension.get(extensionOf(file.name))?.type ?? "";
}

export const mediaAccept = accept(attachmentFormats);
export const mediaImageAccept = accept(
  attachmentFormats.filter(({ type }) => type.startsWith("image/")),
);
export const mediaPreview = (type: string) => byType.get(type)?.preview;
export const isMediaSource = (type: string) => byType.get(type)?.source === true;

export function mediaFormat(type: string, name = "") {
  const extension = extensionOf(name);
  return byExtension.has(extension)
    ? extension.toUpperCase()
    : byType.get(type)?.extensions[0].toUpperCase();
}

export const mediaExtensionCount = byExtension.size;

export const isMediaImage = (type: string) =>
  type.startsWith("image/") && mediaPreview(type) === "inline";

export const mediaPath = (id: string) => `/api/v1/media/files/${encodeURIComponent(id)}`;
export const mediaSizeLimit = attachmentFormats[0].limit;

export const validMediaFile = (file: File) =>
  file.size > 0 && file.size <= mediaSizeLimit && !!mediaType(file);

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
        "Content-Type": mediaType(file),
        "X-Command-Id": commandId,
        "X-Filename": encodeURIComponent(file.name),
      },
    }),
  );
}
