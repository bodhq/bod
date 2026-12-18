import type {
  ApproveDocument,
  CodeListCreate,
  CodeListRead,
  CollectionCreate,
  CollectionRead,
  CollectionValidation,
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
  PreflightRead,
  RecordAssessment,
  StudyEventCreate,
  StudyEventRead,
  TestResultCreate,
  TestResultRead,
} from "@bod/api-client";

import { collectPages, request, useAuthStore, useDomainCommand, useTranslation } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";
import { useRef } from "react";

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
  studyEvents: (student: string, institution: string) =>
    queryOptions({
      queryKey: [scope, "study-events", student, institution],
      enabled: !!student && !!institution,
      queryFn: ({ signal }) =>
        list<StudyEventRead>(
          "/registry/study-events",
          { student_id: student, institution_id: institution, include_superseded: "true" },
          signal,
        ),
    }),
  codeLists: (code: string) =>
    queryOptions({
      queryKey: [scope, "code-lists", code],
      enabled: !!code,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<CodeListRead[]>("GET", "/api/v1/registry/code-lists", {
              signal,
              query: { code_list: code, offset, limit },
            }),
          signal,
        ),
    }),
  collections: (institution: string) =>
    queryOptions({
      queryKey: [scope, "collections", institution],
      enabled: !!institution,
      queryFn: ({ signal }) =>
        list<CollectionRead>("/registry/collections", { institution_id: institution }, signal),
    }),
  validation: (id: string) =>
    queryOptions({
      queryKey: [scope, "validation", id],
      enabled: !!id,
      queryFn: ({ signal }) =>
        request<CollectionValidation>("GET", `/api/v1/registry/collections/${id}/validation`, {
          signal,
        }),
    }),
  externalTests: (id: string) =>
    queryOptions({
      queryKey: [scope, "external-tests", id],
      enabled: !!id,
      queryFn: ({ signal }) =>
        list<TestResultRead>(`/registry/collections/${id}/external-test-results`, {}, signal),
    }),
};

export const preflightCollection = (id: string, xml: string) =>
  request<PreflightRead>("POST", `/api/v1/registry/collections/${id}/test-preflight`, {
    body: { xml },
  });

export function useSchoolAdministrationActions() {
  const command = useDomainCommand(scope);
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  const send = async (
    path: string,
    body: Record<string, unknown>,
    method: "POST" | "PATCH" = "POST",
  ) => {
    const check = () => {
      if (version !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    };
    check();
    const result = await command.mutateAsync({ path: `/api/v1${path}`, body, method });
    check();
    return result;
  };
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
    createStudyEvent: (body: Omit<StudyEventCreate, "command_id">) =>
      send("/registry/study-events", body),
    createCodeList: (body: Omit<CodeListCreate, "command_id">) =>
      send("/registry/code-lists", body),
    createCollection: (body: Omit<CollectionCreate, "command_id">) =>
      send("/registry/collections", body),
    recordExternalTest: (id: string, body: Omit<TestResultCreate, "command_id">) =>
      send(`/registry/collections/${id}/external-test-results`, body),
  };
}
