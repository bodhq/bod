import type {
  ChangeResponse,
  ContextCreate,
  CreateForm,
  FormProgress,
  FormVersionRead,
  ManageVersion,
  Respond,
  ResponseRead,
  ResponseRevisionRead,
  RevisionCommand,
  SaveResponseDraft,
  UpdateDraft,
} from "@bod/api-client";

import {
  getResponseDraftApiV1FormsVersionsVersionIdResponseDraftGet,
  versionDetailApiV1FormsVersionsVersionIdGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  apiNullableData,
  collectPages,
  downloadText,
  request,
  useCollectionSeries,
  useDomainCommand,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
export const useForms = () =>
  useQuery({
    queryKey: ["forms", "inbox"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<FormVersionRead[]>("GET", "/api/v1/forms", { signal, query: { offset, limit } }),
        signal,
      ),
  });

export const useFormVersion = (id: string) =>
  useQuery({
    queryKey: ["forms", "version", id],
    enabled: !!id && id !== "new",
    gcTime: 0,
    queryFn: async ({ signal }) =>
      apiData(
        await versionDetailApiV1FormsVersionsVersionIdGet({
          client: apiClient,
          signal,
          path: { version_id: id },
        }),
      ),
  });

export const useResponses = (id: string, enabled = true) =>
  useCollectionSeries<ResponseRead>("forms", `/api/v1/forms/versions/${id}/responses`, {}, enabled);
export const useMyResponse = (id: string, user: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["forms", "my-response", id, user],
    enabled: enabled && !!user,
    queryFn: async ({ signal }) => {
      const rows = await request<ResponseRead[]>("GET", `/api/v1/forms/versions/${id}/responses`, {
        signal,
        query: { responded_by: user ?? "", status: "submitted", limit: 1 },
      });
      return rows.find((row) => row.responded_by === user && row.status === "submitted") ?? null;
    },
  });
export function useFormActions() {
  const command = useDomainCommand("forms");
  return {
    ...command,
    context: (id: string, body: Omit<ContextCreate, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/forms/versions/${id}/context`, body }),
    updateDraft: (id: string, body: Omit<UpdateDraft, "command_id">) =>
      command.mutateAsync({ method: "PATCH", path: `/api/v1/forms/versions/${id}`, body }),
    lifecycle: (id: string, body: Omit<ManageVersion, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/forms/versions/${id}/lifecycle`, body }),
    saveResponseDraft: (id: string, body: Omit<SaveResponseDraft, "command_id">) =>
      command.mutateAsync({
        method: "PUT",
        path: `/api/v1/forms/versions/${id}/response-draft`,
        body,
      }),
    changeResponse: (id: string, responseId: string, body: Omit<ChangeResponse, "command_id">) =>
      command.mutateAsync({
        path: `/api/v1/forms/versions/${id}/responses/${responseId}/change`,
        body,
      }),
    create: (body: Omit<CreateForm, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/forms", body }),
    version: (id: string, body: Omit<CreateForm, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/forms/${id}/versions`, body }),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/forms/versions/${id}/publish`, body }),
    respond: (id: string, body: Omit<Respond, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/forms/versions/${id}/responses`, body }),
  };
}
export function useFormExport() {
  return useMutation({
    retry: false,
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      const csv = await request<string>("GET", `/api/v1/forms/versions/${id}/export`, {});
      downloadText(`${title}.csv`, csv, "text/csv;charset=utf-8");
    },
  });
}

export const formApi = {
  draft: async (id: string, signal?: AbortSignal) => {
    const result = await getResponseDraftApiV1FormsVersionsVersionIdResponseDraftGet({
      client: apiClient,
      path: { version_id: id },
      signal,
    });
    return apiNullableData(result);
  },
  progress: (id: string, offset: number, signal?: AbortSignal) =>
    request<FormProgress>("GET", `/api/v1/forms/versions/${id}/progress`, {
      query: { offset, limit: 50 },
      signal,
    }),
  history: (versionId: string, responseId: string, offset: number, signal?: AbortSignal) =>
    request<ResponseRevisionRead[]>(
      "GET",
      `/api/v1/forms/versions/${versionId}/responses/${responseId}/history`,
      { query: { offset, limit: 50 }, signal },
    ),
};
