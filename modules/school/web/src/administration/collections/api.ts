import type {
  AssignExpert,
  ConfirmProfile,
  CreateSnapshot,
  GuidanceRequest,
  ImportedCodeList,
  ImportOfficialCodes,
  ReportingRecordCreate,
  ReportingRecordRead,
  ReportReceipt,
  BodSchoolRegistryCollectionSnapshotsSnapshotRead as Snapshot,
  SupplementExport,
  SupplementInput,
} from "@bod/api-client";

import {
  assignExpertApiV1RegistryReportProfilesInstitutionsInstitutionIdExpertsPost,
  confirmProfileApiV1RegistryReportProfilesProfileIdConfirmationsPost,
  createRecordApiV1RegistryReportProfilesProfileIdRecordsPost,
  createSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsPost,
  expertsApiV1RegistryReportProfilesInstitutionsInstitutionIdExpertsGet,
  exportSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdExportGet,
  guidanceApiV1RegistryReportProfilesProfileIdRecordsRecordIdGuidanceGet,
  importCodesApiV1RegistryReportProfilesProfileIdCodeListsImportPost,
  institutionChoicesApiV1RegistryReportProfilesInstitutionsGet,
  listConfirmationsApiV1RegistryReportProfilesProfileIdConfirmationsGet,
  listProfilesApiV1RegistryReportProfilesGet,
  listReceiptsApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdReceiptsGet,
  listRecordsApiV1RegistryReportProfilesProfileIdRecordsGet,
  listSnapshotsApiV1RegistryCollectionsCollectionIdSnapshotsGet,
  previewGuidanceApiV1RegistryReportProfilesProfileIdRecordsGuidancePreviewPost,
  previewSnapshotApiV1RegistryCollectionsCollectionIdSnapshotPreviewPost,
  readRecordApiV1RegistryReportProfilesProfileIdRecordsRecordIdGet,
  readSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdGet,
  recordReceiptApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdReceiptsPost,
} from "@bod/api-client/sdk.gen";
import {
  type ApiError,
  apiClient,
  apiData,
  collectPages,
  i18n,
  localizedApiError,
  PAGE_SIZE,
  useDomainCommand,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";

import { fileChecksum } from "./file-checksum";

const scope = "school-administration";
type Payload<T> = Omit<T, "command_id">;

export async function previewFields(profile_id: string, body: GuidanceRequest) {
  return apiData(
    await previewGuidanceApiV1RegistryReportProfilesProfileIdRecordsGuidancePreviewPost({
      client: apiClient,
      path: { profile_id },
      body,
    }),
  );
}

export const reporting = {
  schools: (assignedOnly = false) =>
    queryOptions({
      queryKey: [scope, "report-institutions", assignedOnly],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await institutionChoicesApiV1RegistryReportProfilesInstitutionsGet({
                client: apiClient,
                signal,
                query: { offset, limit, assigned_only: assignedOnly },
              }),
            ),
          signal,
        ),
    }),
  experts: (institution: string) =>
    queryOptions({
      queryKey: [scope, "report-experts", institution],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await expertsApiV1RegistryReportProfilesInstitutionsInstitutionIdExpertsGet({
            client: apiClient,
            path: { institution_id: institution },
            signal,
          }),
        ),
    }),
  profiles: () =>
    queryOptions({
      queryKey: [scope, "report-profiles"],
      queryFn: async ({ signal }) =>
        apiData(await listProfilesApiV1RegistryReportProfilesGet({ client: apiClient, signal })),
    }),
  confirmations: (id: string, institution: string) =>
    queryOptions({
      queryKey: [scope, "confirmations", id, institution],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listConfirmationsApiV1RegistryReportProfilesProfileIdConfirmationsGet({
                client: apiClient,
                signal,
                path: { profile_id: id },
                query: { institution_id: institution, offset, limit },
              }),
            ),
          signal,
        ),
    }),
  records: (id: string, institution: string, offset: number, student: string) =>
    queryOptions({
      queryKey: [scope, "report-records", id, institution, offset, student],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await listRecordsApiV1RegistryReportProfilesProfileIdRecordsGet({
            client: apiClient,
            signal,
            path: { profile_id: id },
            query: {
              institution_id: institution,
              offset,
              limit: PAGE_SIZE,
              latest_only: true,
              student_id: student || undefined,
            },
          }),
        ),
    }),
  record: (id: string, record: string) =>
    queryOptions({
      queryKey: [scope, "report-record", id, record],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await readRecordApiV1RegistryReportProfilesProfileIdRecordsRecordIdGet({
            client: apiClient,
            signal,
            path: { profile_id: id, record_id: record },
          }),
        ),
    }),
  guidance: (id: string, record: string) =>
    queryOptions({
      queryKey: [scope, "report-guidance", id, record],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await guidanceApiV1RegistryReportProfilesProfileIdRecordsRecordIdGuidanceGet({
            client: apiClient,
            signal,
            path: { profile_id: id, record_id: record },
          }),
        ),
    }),
  snapshots: (id: string) =>
    queryOptions({
      queryKey: [scope, "snapshots", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listSnapshotsApiV1RegistryCollectionsCollectionIdSnapshotsGet({
                client: apiClient,
                path: { collection_id: id },
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  snapshot: (id: string, snapshot: string) =>
    queryOptions({
      queryKey: [scope, "snapshot", id, snapshot],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await readSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdGet({
            client: apiClient,
            signal,
            path: { collection_id: id, snapshot_id: snapshot },
          }),
        ),
    }),
  receipts: (id: string, snapshot: string) =>
    queryOptions({
      queryKey: [scope, "receipts", id, snapshot],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await listReceiptsApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdReceiptsGet({
            client: apiClient,
            signal,
            path: { collection_id: id, snapshot_id: snapshot },
          }),
        ),
    }),
  preview: async (id: string, supplements?: SupplementInput) =>
    apiData(
      await previewSnapshotApiV1RegistryCollectionsCollectionIdSnapshotPreviewPost({
        client: apiClient,
        body: supplements ? { supplements } : undefined,
        path: { collection_id: id },
      }),
    ),
  download: async (
    snapshot: Pick<Snapshot, "id" | "collection_id" | "filename" | "export_sha256">,
    checkSession: () => void,
    attachment?: SupplementExport,
  ) => {
    checkSession();
    const expected = attachment ? attachment.sha256 : snapshot.export_sha256;
    if (!expected || !/^[a-f0-9]{64}$/.test(expected) || !globalThis.crypto?.subtle)
      throw new Error(i18n.t("school:report.unverifiableDownload"));
    const data = apiData(
      await exportSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdExportGet({
        client: apiClient,
        parseAs: "blob",
        query: attachment ? { file_type: attachment.version } : undefined,
        path: { collection_id: snapshot.collection_id, snapshot_id: snapshot.id },
      }),
    );
    checkSession();
    const xml: unknown = data;
    if (!(xml instanceof Blob) || !xml.size || !/^application\/xml(?:;|$)/i.test(xml.type))
      throw new TypeError(i18n.t("school:report.invalidDownload"));
    const actual = await fileChecksum(xml);
    checkSession();
    if (actual !== expected) throw new Error(i18n.t("school:report.downloadMismatch"));
    const url = URL.createObjectURL(xml);
    const link = document.createElement("a");
    link.href = url;
    link.download = attachment?.filename || snapshot.filename || "export.xml";
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  },
};

export function useReportingActions() {
  const command = useDomainCommand(scope);
  const cache = useQueryClient();
  return {
    ...command,
    assignExpert: async (institution: string, body: Payload<AssignExpert>) => {
      try {
        return await command.mutateAsync({
          key: reporting.experts(institution).queryKey,
          body,
          execute: async (command_id) =>
            apiData(
              await assignExpertApiV1RegistryReportProfilesInstitutionsInstitutionIdExpertsPost({
                client: apiClient,
                path: { institution_id: institution },
                body: { ...body, command_id },
              }),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        if (failure.reason === "registry_expert_unavailable") {
          throw localizedApiError(failure, i18n.t("school:report.expertUnavailable"));
        }
        if (failure.reason === "stale_revision") {
          void cache.invalidateQueries({ queryKey: reporting.experts(institution).queryKey });
        }
        throw error;
      }
    },
    importCodes: (id: string, body: Payload<ImportOfficialCodes>) =>
      command.mutateAsync({
        key: [scope, "import-codes", id],
        body,
        execute: async (command_id) =>
          apiData(
            await importCodesApiV1RegistryReportProfilesProfileIdCodeListsImportPost({
              client: apiClient,
              path: { profile_id: id },
              body: { ...body, command_id },
            }),
          ),
      }) as Promise<ImportedCodeList[]>,
    confirm: (id: string, body: Payload<ConfirmProfile>) =>
      command.mutateAsync({
        key: reporting.confirmations(id, body.institution_id).queryKey,
        body,
        execute: async (command_id) =>
          apiData(
            await confirmProfileApiV1RegistryReportProfilesProfileIdConfirmationsPost({
              client: apiClient,
              path: { profile_id: id },
              body: { ...body, command_id },
            }),
          ),
      }),
    record: async (id: string, body: Payload<ReportingRecordCreate>) => {
      const result = (await command.mutateAsync({
        key: [scope, "report-record", id],
        execute: async (command_id) =>
          apiData(
            await createRecordApiV1RegistryReportProfilesProfileIdRecordsPost({
              client: apiClient,
              path: { profile_id: id },
              body: { ...body, command_id },
            }),
          ),
        body,
      })) as ReportingRecordRead;
      void cache.invalidateQueries({
        queryKey: [...workspaceKey, "registry-student", body.student_id],
      });
      void cache.invalidateQueries({ queryKey: [...workspaceKey, "registry-students"] });
      return result;
    },
    snapshot: (id: string, body: Payload<CreateSnapshot>) =>
      command.mutateAsync({
        key: reporting.snapshots(id).queryKey,
        body,
        execute: async (command_id) =>
          apiData(
            await createSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsPost({
              client: apiClient,
              path: { collection_id: id },
              body: { ...body, command_id },
            }),
          ),
      }) as Promise<Snapshot>,
    receipt: async (id: string, snapshot: string, body: Payload<ReportReceipt>) => {
      try {
        return await command.mutateAsync({
          key: reporting.receipts(id, snapshot).queryKey,
          body,
          execute: async (command_id) =>
            apiData(
              await recordReceiptApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdReceiptsPost(
                {
                  client: apiClient,
                  path: { collection_id: id, snapshot_id: snapshot },
                  body: { ...body, command_id },
                },
              ),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        if (
          failure.reason === "registry_receipt_stale" ||
          failure.reason === "registry_receipt_mismatch"
        ) {
          void cache.invalidateQueries({ queryKey: reporting.receipts(id, snapshot).queryKey });
          void cache.invalidateQueries({ queryKey: reporting.snapshot(id, snapshot).queryKey });
          throw localizedApiError(failure, i18n.t("school:review.receiptChanged"));
        }
        throw error;
      }
    },
  };
}
