import type { AssignmentDraftRead, SaveAssignmentDraft } from "@bod/api-client";

import { getDraftApiV1AssignmentsAssignmentIdDraftGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiNullableData,
  uploadMediaFile,
  useAuthStore,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

export const workQuery = (assignment: string) =>
  queryOptions({
    queryKey: ["assignments", "work-draft", assignment],
    gcTime: 0,
    queryFn: async ({ signal }): Promise<AssignmentDraftRead | null> => {
      const result = await getDraftApiV1AssignmentsAssignmentIdDraftGet({
        client: apiClient,
        path: { assignment_id: assignment },
        signal,
      });
      return apiNullableData(result);
    },
  });

export function useWorkActions(assignment: string) {
  const command = useDomainCommand("assignments");
  const [uploading, setUploading] = useState(0);
  const client = useQueryClient();
  const uploads = useRef(new WeakMap<File, { command: string; id?: string }>()).current;
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  const checkSession = () => {
    if (version !== useAuthStore.getState().sessionVersion) {
      throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    }
  };
  return {
    uploading,
    save: async (body: Omit<SaveAssignmentDraft, "command_id">) => {
      checkSession();
      const result = await command.mutateAsync({
        method: "PUT",
        path: `/api/v1/assignments/${assignment}/draft`,
        body,
      });
      checkSession();
      client.setQueryData(workQuery(assignment).queryKey, result as AssignmentDraftRead);
      return result as AssignmentDraftRead;
    },
    submit: async (text: string, files: File[]) => {
      checkSession();
      const ids: string[] = [];
      try {
        for (const file of files) {
          const upload = uploads.get(file) ?? { command: crypto.randomUUID() };
          uploads.set(file, upload);
          if (!upload.id) {
            setUploading(ids.length + 1);
            const result = await uploadMediaFile(file, upload.command);
            checkSession();
            upload.id = result.id;
          }
          ids.push(upload.id);
        }
      } finally {
        setUploading(0);
      }
      const result = await command.mutateAsync({
        path: `/api/v1/assignments/${assignment}/submissions`,
        body: { text, file_ids: ids },
      });
      checkSession();
      return result;
    },
  };
}
