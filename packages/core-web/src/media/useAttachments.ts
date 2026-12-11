import type { MediaAttachmentRead, MediaFileRead } from "@bod/api-client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { apiClient } from "../api/client";
import { apiVoid } from "../api/result";
import { usePagedCollection } from "../api/usePagedCollection";
import { request } from "../records/api";
import { uploadMediaFile } from "./upload";

export function useAttachments(sourceType: string, sourceId: string) {
  const query = usePagedCollection<MediaAttachmentRead>("attachments", "/api/v1/media/links", {
    source_type: sourceType,
    source_id: sourceId,
  });
  const client = useQueryClient();
  const attempt = useRef<{
    file: File;
    uploadId: string;
    linkId: string;
    uploaded?: MediaFileRead;
  } | null>(null);
  const upload = useMutation({
    retry: false,
    mutationFn: async (file: File) => {
      if (attempt.current?.file !== file)
        attempt.current = { file, uploadId: crypto.randomUUID(), linkId: crypto.randomUUID() };
      const current = attempt.current;
      if (!current.uploaded) current.uploaded = await uploadMediaFile(file, current.uploadId);
      await request("POST", "/api/v1/media/links", {
        body: {
          command_id: current.linkId,
          file_id: current.uploaded.id,
          source_type: sourceType,
          source_id: sourceId,
        },
      });
      attempt.current = null;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["attachments"] });
    },
  });
  const remove = useMutation({
    retry: false,
    mutationFn: async (id: string) =>
      apiVoid(await apiClient.delete({ url: `/api/v1/media/links/${id}` })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["attachments"] });
    },
  });
  return { query, upload, remove };
}
