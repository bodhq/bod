import type {
  ConfirmProfile,
  CreateSnapshot,
  FieldGuidance,
  GuidanceRequest,
  ImportedCodeList,
  ImportOfficialCodes,
  ProfileConfirmationRead,
  ReceiptRead,
  ReportingRecordCreate,
  ReportingRecordRead,
  ReportProfileRead,
  ReportReceipt,
  BodSchoolRegistryCollectionSnapshotsSnapshotRead as Snapshot,
  SnapshotPreview,
} from "@bod/api-client";

import {
  exportSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdExportGet,
  institutionChoicesApiV1RegistryReportProfilesInstitutionsGet,
  previewGuidanceApiV1RegistryReportProfilesProfileIdRecordsGuidancePreviewPost,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  i18n,
  request,
  useDomainCommand,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";

const scope = "school-administration";
const profiles = "/api/v1/registry/report-profiles";
const collections = "/api/v1/registry/collections";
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
  schools: () =>
    queryOptions({
      queryKey: [scope, "report-institutions"],
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await institutionChoicesApiV1RegistryReportProfilesInstitutionsGet({
                client: apiClient,
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  profiles: () =>
    queryOptions({
      queryKey: [scope, "report-profiles"],
      queryFn: ({ signal }) => request<ReportProfileRead[]>("GET", profiles, { signal }),
    }),
  confirmations: (id: string, institution: string) =>
    queryOptions({
      queryKey: [scope, "confirmations", id, institution],
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<ProfileConfirmationRead[]>("GET", `${profiles}/${id}/confirmations`, {
              signal,
              query: { institution_id: institution, offset, limit },
            }),
          signal,
        ),
    }),
  records: (id: string, institution: string, offset: number, student: string) =>
    queryOptions({
      queryKey: [scope, "report-records", id, institution, offset, student],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<ReportingRecordRead[]>("GET", `${profiles}/${id}/records`, {
          signal,
          query: {
            institution_id: institution,
            offset,
            limit: 50,
            latest_only: "true",
            ...(student ? { student_id: student } : {}),
          },
        }),
    }),
  record: (id: string, record: string) =>
    queryOptions({
      queryKey: [scope, "report-record", id, record],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<ReportingRecordRead>("GET", `${profiles}/${id}/records/${record}`, { signal }),
    }),
  guidance: (id: string, record: string) =>
    queryOptions({
      queryKey: [scope, "report-guidance", id, record],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<FieldGuidance[]>("GET", `${profiles}/${id}/records/${record}/guidance`, { signal }),
    }),
  snapshots: (id: string) =>
    queryOptions({
      queryKey: [scope, "snapshots", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<Snapshot[]>("GET", `${collections}/${id}/snapshots`, {
              signal,
              query: { offset, limit },
            }),
          signal,
        ),
    }),
  snapshot: (id: string, snapshot: string) =>
    queryOptions({
      queryKey: [scope, "snapshot", id, snapshot],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<Snapshot>("GET", `${collections}/${id}/snapshots/${snapshot}`, { signal }),
    }),
  receipts: (id: string, snapshot: string) =>
    queryOptions({
      queryKey: [scope, "receipts", id, snapshot],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<ReceiptRead[]>("GET", `${collections}/${id}/snapshots/${snapshot}/receipts`, {
          signal,
        }),
    }),
  preview: (id: string) =>
    request<SnapshotPreview>("POST", `${collections}/${id}/snapshot-preview`),
  download: async (snapshot: Snapshot) => {
    const data = apiData(
      await exportSnapshotApiV1RegistryCollectionsCollectionIdSnapshotsSnapshotIdExportGet({
        client: apiClient,
        parseAs: "blob",
        path: { collection_id: snapshot.collection_id, snapshot_id: snapshot.id },
      }),
    );
    const xml: unknown = data;
    if (!(xml instanceof Blob)) throw new TypeError(i18n.t("school:report.invalidDownload"));
    const url = URL.createObjectURL(xml);
    const link = document.createElement("a");
    link.href = url;
    link.download = snapshot.filename || "export.xml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};

export function useReportingActions() {
  const command = useDomainCommand(scope);
  const cache = useQueryClient();
  return {
    ...command,
    importCodes: (id: string, body: Payload<ImportOfficialCodes>) =>
      command.mutateAsync({ path: `${profiles}/${id}/code-lists/import`, body }) as Promise<
        ImportedCodeList[]
      >,
    confirm: (id: string, body: Payload<ConfirmProfile>) =>
      command.mutateAsync({ path: `${profiles}/${id}/confirmations`, body }),
    record: async (id: string, body: Payload<ReportingRecordCreate>) => {
      const result = (await command.mutateAsync({
        path: `${profiles}/${id}/records`,
        body,
      })) as ReportingRecordRead;
      void cache.invalidateQueries({
        queryKey: [...workspaceKey, "registry-student", body.student_id],
      });
      void cache.invalidateQueries({ queryKey: [...workspaceKey, "registry-students"] });
      return result;
    },
    snapshot: (id: string, body: Payload<CreateSnapshot>) =>
      command.mutateAsync({ path: `${collections}/${id}/snapshots`, body }) as Promise<Snapshot>,
    receipt: (id: string, snapshot: string, body: Payload<ReportReceipt>) =>
      command.mutateAsync({ path: `${collections}/${id}/snapshots/${snapshot}/receipts`, body }),
  };
}
