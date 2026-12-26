import type {
  ApproveDocument,
  CodeListCreate,
  CollectionCreate,
  ConfirmTransfer,
  DocumentCreate,
  DocumentRead,
  IncidentCreate,
  IncidentRead,
  InstitutionCreate,
  InstitutionRead,
  InstitutionUpdate,
  ObligationCreate,
  ObligationRead,
  ObligationUpdate,
  OrganizationCreate,
  OrganizationRead,
  OrganizationUpdate,
  PreflightInput,
  RecordAssessment,
  StudyEventCreate,
  StudyTransfer,
  TestResultCreate,
} from "@bod/api-client";

import {
  confirmImportApiV1RegistryStudyEventsImportPost,
  createCodeListApiV1RegistryCodeListsPost,
  createCollectionApiV1RegistryCollectionsPost,
  createEventApiV1RegistryStudyEventsPost,
  listCodeListsApiV1RegistryCodeListsGet,
  listCollectionsApiV1RegistryCollectionsGet,
  listEventsApiV1RegistryStudyEventsGet,
  listTestResultsApiV1RegistryCollectionsCollectionIdExternalTestResultsGet,
  preflightApiV1RegistryCollectionsCollectionIdTestPreflightPost,
  previewImportApiV1RegistryStudyEventsImportPreviewPost,
  recordTestResultApiV1RegistryCollectionsCollectionIdExternalTestResultsPost,
  validateCollectionApiV1RegistryCollectionsCollectionIdValidationGet,
} from "@bod/api-client/sdk.gen";
import {
  type ApiError,
  apiClient,
  apiData,
  collectPages,
  i18n,
  localizedApiError,
  PAGE_SIZE,
  request,
  useCommandSender,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";

export const codeListPageSize = 10;
const scope = "school-administration";
const list = <T>(path: string, query: Record<string, string>, signal: AbortSignal) =>
  collectPages(
    (offset, limit) =>
      request<T[]>("GET", `/api/v1${path}`, { signal, query: { ...query, offset, limit } }),
    signal,
  );

export const administrationQueries = {
  organizations: (enabled = true) =>
    queryOptions({
      queryKey: [scope, "organizations"],
      enabled,
      queryFn: ({ signal }) => list<OrganizationRead>("/registry/organizations", {}, signal),
    }),
  institutions: (organization: string) =>
    queryOptions({
      queryKey: [scope, "institutions", organization],
      enabled: !!organization,
      queryFn: ({ signal }) =>
        list<InstitutionRead>("/registry/institutions", { organization_id: organization }, signal),
    }),
  incidents: (kind: "student" | "employee") =>
    queryOptions({
      queryKey: [scope, "incidents", kind],
      gcTime: 0,
      queryFn: ({ signal }) => list<IncidentRead>("/incidents", { person_kind: kind }, signal),
    }),
  obligations: (institution: string) =>
    queryOptions({
      queryKey: [scope, "obligations", institution],
      enabled: !!institution,
      queryFn: ({ signal }) =>
        list<ObligationRead>("/registry/obligations", { institution_id: institution }, signal),
    }),
  documents: (institution: string) =>
    queryOptions({
      queryKey: [scope, "documents", institution],
      enabled: !!institution,
      queryFn: ({ signal }) =>
        list<DocumentRead>("/registry/documents", { institution_id: institution }, signal),
    }),
  studyEvents: (student: string, institution: string, includeSuperseded: boolean, offset: number) =>
    queryOptions({
      queryKey: [scope, "study-events", student, institution, includeSuperseded, offset],
      enabled: !!student && !!institution,
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await listEventsApiV1RegistryStudyEventsGet({
            client: apiClient,
            signal,
            query: {
              student_id: student,
              institution_id: institution,
              include_superseded: includeSuperseded,
              offset,
              limit: PAGE_SIZE,
            },
          }),
        ),
    }),
  codeLists: (code: string, offset: number) =>
    queryOptions({
      queryKey: [scope, "code-lists", code, offset],
      enabled: !!code,
      queryFn: async ({ signal }) =>
        apiData(
          await listCodeListsApiV1RegistryCodeListsGet({
            client: apiClient,
            signal,
            query: { code_list: code, offset, limit: codeListPageSize },
          }),
        ),
    }),
  collections: (institution: string, offset: number) =>
    queryOptions({
      queryKey: [scope, "collections", institution, offset],
      enabled: !!institution,
      queryFn: async ({ signal }) =>
        apiData(
          await listCollectionsApiV1RegistryCollectionsGet({
            client: apiClient,
            signal,
            query: { institution_id: institution, offset, limit: PAGE_SIZE },
          }),
        ),
    }),
  validation: (id: string) =>
    queryOptions({
      queryKey: [scope, "validation", id],
      enabled: !!id,
      queryFn: async ({ signal }) =>
        apiData(
          await validateCollectionApiV1RegistryCollectionsCollectionIdValidationGet({
            client: apiClient,
            signal,
            path: { collection_id: id },
          }),
        ),
    }),
  externalTests: (id: string, offset: number) =>
    queryOptions({
      queryKey: [scope, "external-tests", id, offset],
      enabled: !!id,
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await listTestResultsApiV1RegistryCollectionsCollectionIdExternalTestResultsGet({
            client: apiClient,
            signal,
            path: { collection_id: id },
            query: { offset, limit: PAGE_SIZE },
          }),
        ),
    }),
};

export const previewStudyTransfer = async (body: StudyTransfer) =>
  apiData(
    await previewImportApiV1RegistryStudyEventsImportPreviewPost({ client: apiClient, body }),
  );

export const preflightCollection = async (id: string, body: PreflightInput) =>
  apiData(
    await preflightApiV1RegistryCollectionsCollectionIdTestPreflightPost({
      client: apiClient,
      path: { collection_id: id },
      body,
    }),
  );

export function useSchoolAdministrationActions() {
  const cache = useQueryClient();
  const { send, command } = useCommandSender(scope, "/api/v1");
  return {
    createIncident: (body: Omit<IncidentCreate, "command_id">) => send("/incidents", body),
    assessIncident: (id: string, body: Omit<RecordAssessment, "command_id">) =>
      send(`/incidents/${id}/report-assessment`, body),
    createOrganization: (body: Omit<OrganizationCreate, "command_id">) =>
      send("/registry/organizations", body),
    updateOrganization: (id: string, body: Omit<OrganizationUpdate, "command_id">) =>
      send(`/registry/organizations/${id}`, body, "PATCH"),
    createInstitution: (body: Omit<InstitutionCreate, "command_id">) =>
      send("/registry/institutions", body),
    updateInstitution: (id: string, body: Omit<InstitutionUpdate, "command_id">) =>
      send(`/registry/institutions/${id}`, body, "PATCH"),
    createObligation: (body: Omit<ObligationCreate, "command_id">) =>
      send("/registry/obligations", body),
    updateObligation: (id: string, body: Omit<ObligationUpdate, "command_id">) =>
      send(`/registry/obligations/${id}`, body, "PATCH"),
    createDocument: (body: Omit<DocumentCreate, "command_id">) => send("/registry/documents", body),
    approveDocument: (id: string, body: Omit<ApproveDocument, "command_id">) =>
      send(`/registry/documents/${id}/approval`, body),
    importStudyEvents: async (body: Omit<ConfirmTransfer, "command_id">) => {
      const key = [scope, "study-events", body.student_id, body.institution_id];
      try {
        return await command.mutateAsync({
          key,
          body,
          execute: async (command_id) =>
            apiData(
              await confirmImportApiV1RegistryStudyEventsImportPost({
                client: apiClient,
                body: { ...body, command_id },
              }),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        if (failure.reason !== "stale_revision") throw error;
        void cache.invalidateQueries({ queryKey: key });
        throw localizedApiError(failure, i18n.t("school:review.studyChanged"));
      }
    },
    createStudyEvent: async (body: Omit<StudyEventCreate, "command_id">) => {
      const key = [scope, "study-events", body.student_id, body.institution_id];
      try {
        return await command.mutateAsync({
          key,
          body,
          execute: async (command_id) =>
            apiData(
              await createEventApiV1RegistryStudyEventsPost({
                client: apiClient,
                body: { ...body, command_id },
              }),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        if (
          failure.reason === "registry_study_already_corrected" ||
          failure.reason === "stale_revision"
        ) {
          void cache.invalidateQueries({ queryKey: key });
          throw localizedApiError(failure, i18n.t("school:review.studyChanged"));
        }
        throw error;
      }
    },
    createCodeList: (body: Omit<CodeListCreate, "command_id">) =>
      command.mutateAsync({
        key: [scope, "create-code-lists"],
        body,
        execute: async (command_id) =>
          apiData(
            await createCodeListApiV1RegistryCodeListsPost({
              client: apiClient,
              body: { ...body, command_id },
            }),
          ),
      }),
    createCollection: (body: Omit<CollectionCreate, "command_id">) =>
      command.mutateAsync({
        key: [scope, "create-collections"],
        body,
        execute: async (command_id) =>
          apiData(
            await createCollectionApiV1RegistryCollectionsPost({
              client: apiClient,
              body: { ...body, command_id },
            }),
          ),
      }),
    recordExternalTest: (id: string, body: Omit<TestResultCreate, "command_id">) =>
      command.mutateAsync({
        key: [scope, "external-tests", id],
        body,
        execute: async (command_id) =>
          apiData(
            await recordTestResultApiV1RegistryCollectionsCollectionIdExternalTestResultsPost({
              client: apiClient,
              path: { collection_id: id },
              body: { ...body, command_id },
            }),
          ),
      }),
  };
}
