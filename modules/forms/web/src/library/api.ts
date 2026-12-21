import type {
  ChangeResponse,
  ContextCreate,
  CreateForm,
  ManageVersion,
  Respond,
  ResponseRead,
  RevisionCommand,
  SaveResponseDraft,
  UpdateDraft,
} from "@bod/api-client";
import type { FieldRules } from "./field-contract";

import * as sdk from "@bod/api-client/sdk.gen";
import {
  changeResponseApiV1FormsVersionsVersionIdResponsesResponseIdChangePost,
  createApiV1FormsPost,
  createContextApiV1FormsVersionsVersionIdContextPost,
  exportApiV1FormsVersionsVersionIdExportGet,
  formsApiV1FormsGet,
  getResponseDraftApiV1FormsVersionsVersionIdResponseDraftGet,
  manageVersionApiV1FormsVersionsVersionIdLifecyclePost,
  newVersionApiV1FormsFormIdVersionsPost,
  progressApiV1FormsVersionsVersionIdProgressGet,
  publishApiV1FormsVersionsVersionIdPublishPost,
  respondApiV1FormsVersionsVersionIdResponsesPost,
  responseHistoryApiV1FormsVersionsVersionIdResponsesResponseIdHistoryGet,
  responsesApiV1FormsVersionsVersionIdResponsesGet,
  saveResponseDraftApiV1FormsVersionsVersionIdResponseDraftPut,
  updateDraftApiV1FormsVersionsVersionIdPatch,
  versionDetailApiV1FormsVersionsVersionIdGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  apiNullableData,
  collectPages,
  downloadText,
  PAGE_SIZE,
  useDomainCommand,
  usePagedRows,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";

// sestaveni se starsim OpenAPI nema operaci pro vychozi meze
const loadRules = (
  sdk as typeof sdk & {
    fieldRulesApiV1FormsFieldRulesGet?: (options: {
      client: typeof apiClient;
      signal: AbortSignal;
    }) => Promise<{
      data?: FieldRules;
      error?: unknown;
      response?: Response;
      request?: Request;
    }>;
  }
).fieldRulesApiV1FormsFieldRulesGet;

export function useFieldRules() {
  return useQuery({
    queryKey: ["forms", "field-rules"],
    queryFn: async ({ signal }) =>
      loadRules ? apiData(await loadRules({ client: apiClient, signal })) : null,
    staleTime: Infinity,
    retry: false,
  });
}

export const useForms = () =>
  useQuery({
    queryKey: ["forms", "inbox"],
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) =>
          apiData(
            await formsApiV1FormsGet({ client: apiClient, signal, query: { offset, limit } }),
          ),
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
  usePagedRows<ResponseRead>((offset) => ({
    queryKey: ["forms", "responses", id, offset],
    enabled,
    queryFn: async ({ signal }) =>
      apiData(
        await responsesApiV1FormsVersionsVersionIdResponsesGet({
          client: apiClient,
          signal,
          path: { version_id: id },
          query: { offset, limit: PAGE_SIZE },
        }),
      ),
  }));
export const useMyResponse = (id: string, user: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["forms", "my-response", id, user],
    enabled: enabled && !!user,
    queryFn: async ({ signal }) => {
      if (!user) return null;
      const rows = apiData(
        await responsesApiV1FormsVersionsVersionIdResponsesGet({
          client: apiClient,
          path: { version_id: id },
          signal,
          query: { responded_by: user, status: "submitted", limit: 1 },
        }),
      );
      return rows.find((row) => row.responded_by === user && row.status === "submitted") ?? null;
    },
  });
export function useFormActions() {
  const command = useDomainCommand("forms");
  function send<T extends Record<string, unknown>>(
    key: readonly string[],
    body: T,
    execute: (data: T & { command_id: string }) => Promise<unknown>,
  ) {
    return command.mutateAsync({
      key,
      body,
      execute: (command_id) => execute({ ...body, command_id }),
    });
  }
  return {
    ...command,
    context: (id: string, body: Omit<ContextCreate, "command_id">) =>
      send(["context", id], body, async (data) =>
        apiData(
          await createContextApiV1FormsVersionsVersionIdContextPost({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
    updateDraft: (id: string, body: Omit<UpdateDraft, "command_id">) =>
      send(["updateDraft", id], body, async (data) =>
        apiData(
          await updateDraftApiV1FormsVersionsVersionIdPatch({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
    lifecycle: (id: string, body: Omit<ManageVersion, "command_id">) =>
      send(["lifecycle", id], body, async (data) =>
        apiData(
          await manageVersionApiV1FormsVersionsVersionIdLifecyclePost({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
    saveResponseDraft: (id: string, body: Omit<SaveResponseDraft, "command_id">) =>
      send(["saveResponseDraft", id], body, async (data) =>
        apiData(
          await saveResponseDraftApiV1FormsVersionsVersionIdResponseDraftPut({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
    changeResponse: (id: string, responseId: string, body: Omit<ChangeResponse, "command_id">) =>
      send(["changeResponse", id, responseId], body, async (data) =>
        apiData(
          await changeResponseApiV1FormsVersionsVersionIdResponsesResponseIdChangePost({
            client: apiClient,
            path: { version_id: id, response_id: responseId },
            body: data,
          }),
        ),
      ),
    create: (body: Omit<CreateForm, "command_id">) =>
      send(["create"], body, async (data) =>
        apiData(
          await createApiV1FormsPost({
            client: apiClient,
            body: data,
          }),
        ),
      ),
    version: (id: string, body: Omit<CreateForm, "command_id">) =>
      send(["version", id], body, async (data) =>
        apiData(
          await newVersionApiV1FormsFormIdVersionsPost({
            client: apiClient,
            path: { form_id: id },
            body: data,
          }),
        ),
      ),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      send(["publish", id], body, async (data) =>
        apiData(
          await publishApiV1FormsVersionsVersionIdPublishPost({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
    respond: (id: string, body: Omit<Respond, "command_id">) =>
      send(["respond", id], body, async (data) =>
        apiData(
          await respondApiV1FormsVersionsVersionIdResponsesPost({
            client: apiClient,
            path: { version_id: id },
            body: data,
          }),
        ),
      ),
  };
}
export function useFormExport() {
  return useMutation({
    retry: false,
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      const csv = apiData(
        await exportApiV1FormsVersionsVersionIdExportGet({
          client: apiClient,
          path: { version_id: id },
        }),
      );
      downloadText(`${title}.csv`, csv, "text/csv;charset=utf-8");
    },
  });
}

export const formApi = {
  submitted: async (id: string, offset: number, signal: AbortSignal) =>
    apiData(
      await responsesApiV1FormsVersionsVersionIdResponsesGet({
        client: apiClient,
        signal,
        path: { version_id: id },
        query: { status: "submitted", limit: PAGE_SIZE, offset },
      }),
    ),
  draft: async (id: string, signal?: AbortSignal) => {
    const result = await getResponseDraftApiV1FormsVersionsVersionIdResponseDraftGet({
      client: apiClient,
      path: { version_id: id },
      signal,
    });
    return apiNullableData(result);
  },
  progress: async (id: string, offset: number, signal?: AbortSignal) =>
    apiData(
      await progressApiV1FormsVersionsVersionIdProgressGet({
        client: apiClient,
        path: { version_id: id },
        query: { offset, limit: PAGE_SIZE },
        signal,
      }),
    ),
  history: async (versionId: string, responseId: string, offset: number, signal?: AbortSignal) =>
    apiData(
      await responseHistoryApiV1FormsVersionsVersionIdResponsesResponseIdHistoryGet({
        client: apiClient,
        path: { version_id: versionId, response_id: responseId },
        query: { offset, limit: PAGE_SIZE },
        signal,
      }),
    ),
};
