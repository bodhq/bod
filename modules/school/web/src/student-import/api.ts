import type {
  CsvImportPreview,
  ImportPreviewRequest,
  ImportSummary,
  ProfileSelection,
  RevisionCommand,
} from "@bod/api-client/types.gen";
import type { ImportKind } from "./model";

import * as sdk from "@bod/api-client/sdk.gen";
import {
  confirmApiV1SchoolImportsPlanIdConfirmPost,
  migrationProfilesApiV1SchoolImportsProfilesGet,
  parentLinkResultPageApiV1SchoolImportsPlanIdParentLinkResultGet,
  parentResultPageApiV1SchoolImportsPlanIdParentResultGet,
  previewApiV1SchoolImportsPreviewsPost,
  previewCsvApiV1SchoolImportsCsvPreviewsPost,
  profilePreviewApiV1SchoolImportsProfilePreviewsPost,
  recordsResultApiV1SchoolImportsPlanIdRecordsResultGet,
  resultPageApiV1SchoolImportsPlanIdResultGet,
  statusApiV1SchoolImportsPlanIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, request } from "@bod/core";

// se starsim klientem zustane odvolani skryte
const revokePreview = (
  sdk as typeof sdk & {
    revokePreviewApiV1SchoolImportsPlanIdRevokePost?: (options: {
      client: typeof apiClient;
      path: { plan_id: string };
      body: RevisionCommand;
    }) => Promise<{
      data?: ImportSummary;
      error?: unknown;
      response?: Response;
      request?: Request;
    }>;
  }
).revokePreviewApiV1SchoolImportsPlanIdRevokePost;

export const importPageSize = 20;
export const studentImportApi = {
  profiles: async (signal: AbortSignal) =>
    apiData(await migrationProfilesApiV1SchoolImportsProfilesGet({ client: apiClient, signal })),
  previewProfile: async (body: ProfileSelection) =>
    apiData(await profilePreviewApiV1SchoolImportsProfilePreviewsPost({ client: apiClient, body })),
  recent: (offset: number, signal: AbortSignal) =>
    request<ImportSummary[]>("GET", "/api/v1/school/imports", {
      query: { offset, limit: importPageSize },
      signal,
    }),
  preview: async (body: CsvImportPreview) =>
    apiData(await previewCsvApiV1SchoolImportsCsvPreviewsPost({ client: apiClient, body })),
  previewRows: async (body: ImportPreviewRequest) =>
    apiData(await previewApiV1SchoolImportsPreviewsPost({ client: apiClient, body })),
  state: async (id: string, signal?: AbortSignal) =>
    apiData(
      await statusApiV1SchoolImportsPlanIdGet({ client: apiClient, path: { plan_id: id }, signal }),
    ),
  revoke:
    revokePreview &&
    (async (id: string, body: RevisionCommand) =>
      apiData(await revokePreview({ client: apiClient, path: { plan_id: id }, body }))),
  confirm: async (id: string, body: RevisionCommand) =>
    apiData(
      await confirmApiV1SchoolImportsPlanIdConfirmPost({
        client: apiClient,
        path: { plan_id: id },
        body,
      }),
    ),
  results: async (id: string, kind: ImportKind, offset: number, signal?: AbortSignal) => {
    const options = {
      client: apiClient,
      path: { plan_id: id },
      query: { offset, limit: importPageSize },
      signal,
    };
    if (kind === "person") {
      const page = apiData(await recordsResultApiV1SchoolImportsPlanIdRecordsResultGet(options));
      return {
        ...page,
        entries: page.records.map((row) => ({
          key: row.external_id,
          reference: row.external_id,
          created: row.created_person,
          credentials: false,
          enrollment: !!row.class_enrollment_id,
        })),
      };
    }
    if (kind === "parent") {
      const page = apiData(await parentResultPageApiV1SchoolImportsPlanIdParentResultGet(options));
      return {
        ...page,
        entries: page.parents.map((row) => ({
          key: row.external_id,
          reference: row.external_id,
          created: row.created_account,
          credentials: row.credential_issuance_required,
          enrollment: false,
        })),
      };
    }
    if (kind === "parent_link") {
      const page = apiData(
        await parentLinkResultPageApiV1SchoolImportsPlanIdParentLinkResultGet(options),
      );
      return {
        ...page,
        entries: page.parent_links.map((row) => ({
          key: String(row.row),
          reference: String(row.row + 1),
          created: row.created_link || row.created_grant,
          credentials: false,
          enrollment: false,
        })),
      };
    }
    const page = apiData(await resultPageApiV1SchoolImportsPlanIdResultGet(options));
    return {
      ...page,
      entries: page.rows.map((row) => ({
        key: row.external_id,
        reference: row.external_id,
        created: row.created_account,
        credentials: row.credential_issuance_required,
        enrollment: !!row.class_enrollment_id,
      })),
    };
  },
};
