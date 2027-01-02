import type { MediaAttachmentRead, MediaFileRead } from "@bod/api-client";

import { previewFileApiV1MediaFilesFileIdPreviewGet } from "@bod/api-client/sdk.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { apiClient } from "../../api/client";
import { useCollectionSeries } from "../../api/hooks/useCollectionSeries";
import { useCommandSession } from "../../api/hooks/useDomainCommand";
import { apiData, apiVoid } from "../../api/result";
import { request } from "../../records/api";
import { uploadMediaFile } from "../upload";

const links = "/api/v1/media/links";
const source = (source_type: string, source_id: string) => ({ source_type, source_id });

export function useAttachmentPreview(id: string) {
  return useQuery({
    queryKey: ["attachments", "preview", id],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      apiData(
        await previewFileApiV1MediaFilesFileIdPreviewGet({
          client: apiClient,
          path: { file_id: id },
          signal,
        }),
      ),
  });
}

export function useAttachmentList(sourceType: string, sourceId: string, enabled = true) {
  return useCollectionSeries<MediaAttachmentRead>(
    "attachments",
    links,
    source(sourceType, sourceId),
    enabled,
  );
}

export function useAttachments(sourceType: string, sourceId: string, onChange?: () => void) {
  const query = useAttachmentList(sourceType, sourceId);
  const checkSession = useCommandSession();
  const client = useQueryClient();
  const refresh = () => {
    checkSession();
    onChange?.();
    return client.invalidateQueries({
      queryKey: ["attachments", links, source(sourceType, sourceId)],
    });
  };
  type Attempt = { uploadId: string; linkId: string; uploaded?: MediaFileRead };
  const attempts = useRef(new WeakMap<File, Attempt>());
  const upload = useMutation({
    retry: false,
    mutationFn: async ({ files, linked }: { files: File[]; linked: (file: File) => void }) => {
      let changed = false;
      try {
        for (const file of files) {
          checkSession();
          // pri opakovani po chybe zachovame identifikatory nahrani i pripojeni
          const attempt: Attempt = attempts.current.get(file) ?? {
            uploadId: crypto.randomUUID(),
            linkId: crypto.randomUUID(),
          };
          attempts.current.set(file, attempt);
          attempt.uploaded ??= await uploadMediaFile(file, attempt.uploadId);
          checkSession();
          await request("POST", links, {
            body: {
              command_id: attempt.linkId,
              file_id: attempt.uploaded.id,
              source_type: sourceType,
              source_id: sourceId,
            },
          });
          checkSession();
          attempts.current.delete(file);
          changed = true;
          linked(file);
        }
      } finally {
        if (changed) await refresh();
      }
    },
  });
  const remove = useMutation({
    retry: false,
    mutationFn: async (id: string) => {
      checkSession();
      return apiVoid(await apiClient.delete({ url: `${links}/${encodeURIComponent(id)}` }));
    },
    onSuccess: refresh,
  });
  return { query, upload, remove };
}
