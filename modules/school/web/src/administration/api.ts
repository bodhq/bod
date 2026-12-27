import type {
  ApproveDocument,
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
  RecordAssessment,
  StudyEventCreate,
  StudyTransfer,
} from "@bod/api-client";

import {
  confirmImportApiV1RegistryStudyEventsImportPost,
  createEventApiV1RegistryStudyEventsPost,
  listEventsApiV1RegistryStudyEventsGet,
  previewImportApiV1RegistryStudyEventsImportPreviewPost,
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
};

export const previewStudyTransfer = async (body: StudyTransfer) =>
  apiData(
    await previewImportApiV1RegistryStudyEventsImportPreviewPost({ client: apiClient, body }),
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
  };
}
