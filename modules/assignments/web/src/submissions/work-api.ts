import type { AssignmentDraftRead, SaveAssignmentDraft, SubmitAssignment } from "@bod/api-client";

import {
  getDraftApiV1AssignmentsAssignmentIdDraftGet,
  saveDraftApiV1AssignmentsAssignmentIdDraftPut,
  submitApiV1AssignmentsAssignmentIdSubmissionsPost,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  apiNullableData,
  useAttachmentUploads,
  useCommandSession,
  useDomainCommand,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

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
  const upload = useAttachmentUploads();
  const checkSession = useCommandSession();
  const path = { assignment_id: assignment };
  async function prepare(text: string, stored: string[], files: File[]) {
    try {
      return { text, file_ids: [...stored, ...(await upload(files, setUploading))] } satisfies Omit<
        SubmitAssignment,
        "command_id"
      >;
    } finally {
      setUploading(0);
    }
  }
  return {
    uploading,
    prepare,
    save: async (body: Omit<SaveAssignmentDraft, "command_id">) => {
      const result = (await command.mutateAsync({
        key: ["saveDraft", assignment],
        body,
        execute: async (command_id) =>
          apiData(
            await saveDraftApiV1AssignmentsAssignmentIdDraftPut({
              client: apiClient,
              path,
              body: { ...body, command_id },
            }),
          ),
      })) as AssignmentDraftRead;
      checkSession();
      client.setQueryData(workQuery(assignment).queryKey, result);
      return result;
    },
    submit: async (text: string, stored: string[], files: File[]) => {
      const body = await prepare(text, stored, files);
      const result = await command.mutateAsync({
        key: ["submit", assignment],
        body,
        execute: async (command_id) =>
          apiData(
            await submitApiV1AssignmentsAssignmentIdSubmissionsPost({
              client: apiClient,
              path,
              body: { ...body, command_id },
            }),
          ),
      });
      checkSession();
      client.setQueryData(workQuery(assignment).queryKey, null);
      return result;
    },
  };
}
