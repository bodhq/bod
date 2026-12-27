import type { ApiError } from "@bod/core";
import type { CollectionReview } from "../hooks/useCollectionReview";

import {
  Button,
  DateText,
  DetailList,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  Stack,
  useCommandSession,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { reporting, useReportingActions } from "../api";
import { useReportAccess } from "../hooks/useReportAccess";
import { ReportFindings } from "./ReportFindings";
import { ReportReceipts } from "./ReportReceipts";
import { SavedFindings } from "./SavedFindings";

export function CollectionSnapshots({ id, review }: { id: string; review: CollectionReview }) {
  const { t } = useTranslation("school");
  const { t: coreT } = useTranslation();
  const access = useReportAccess();
  const list = useQuery({ ...reporting.snapshots(id), enabled: !!access?.history });
  const { selected, select, preview } = review;
  const create = useReportingActions();
  const failure = create.error as ApiError | null;
  const stale = failure?.reason === "registry_snapshot_stale" || failure?.status === 409;
  const plan =
    access?.approve && !stale && preview.isSuccess && preview.data.collection_id === id
      ? preview.data
      : undefined;
  const current = selected || list.data?.[0]?.id;
  return (
    <Panel stack>
      <PanelHeader
        title={
          <span ref={review.heading} tabIndex={-1}>
            {t("report.versions")}
          </span>
        }
        description={t("report.localOnly")}
        actions={
          access?.approve && (
            <Button
              variant="secondary"
              isLoading={preview.isPending}
              disabled={create.isPending}
              onClick={() => {
                create.reset();
                preview.mutate();
              }}
            >
              {t("report.check")}
            </Button>
          )
        }
      />
      {access?.approve && access.write && (
        <details open={!!review.file || undefined}>
          <DisclosureSummary>{t("report.supplements")}</DisclosureSummary>
          {!review.file ? (
            <Input
              type="file"
              accept=".json,application/json"
              label={t("report.supplements")}
              description={t("report.supplementHint")}
              disabled={create.isPending || preview.isPending}
              onChange={(event) => {
                create.reset();
                review.changeFile(event.target.files?.[0]);
              }}
            />
          ) : (
            <div className="page-actions">
              <span className="break-all">{review.file.name}</span>
              <Button
                variant="secondary"
                disabled={create.isPending || preview.isPending}
                onClick={() => {
                  create.reset();
                  review.changeFile();
                }}
              >
                {coreT("common.remove")}
              </Button>
            </div>
          )}
        </details>
      )}
      {access?.approve && preview.isError && <ErrorState error={preview.error} />}
      {access?.approve && preview.isSuccess && !plan && (
        <ErrorState message={t("review.changed")} />
      )}
      {plan && (
        <Stack>
          <strong>
            {t("report.counts", { students: plan.student_count, records: plan.record_count })}
          </strong>
          <ReportFindings issues={plan.issues} review={review} busy={create.isPending} />
          {plan.confirmation_available && (
            <div className="page-actions">
              <Button
                isLoading={create.isPending}
                onClick={() =>
                  void create
                    .snapshot(id, {
                      expected_source_revision: plan.source_revision,
                      ...(plan.supplements ? { supplements: plan.supplements } : {}),
                    })
                    .then((row) => {
                      select(row.id);
                      preview.reset();
                    })
                    .catch(() => {})
                }
              >
                {t("report.freeze")}
              </Button>
            </div>
          )}
          {create.isError && <ErrorState error={create.error} />}
        </Stack>
      )}
      {!access?.history ? null : list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : !current ? (
        <EmptyState title={t("report.none")} />
      ) : (
        <>
          <Select label={t("report.version")} value={current} onValueChange={select}>
            {list.data.map((row) => (
              <option value={row.id} key={row.id}>
                {t("report.versionLabel", { number: row.number, count: row.record_count })}
              </option>
            ))}
          </Select>
          <SnapshotDetail key={current} id={id} snapshot={current} />
        </>
      )}
    </Panel>
  );
}

function SnapshotDetail({ id, snapshot }: { id: string; snapshot: string }) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const detail = useQuery(reporting.snapshot(id, snapshot));
  const confirm = useConfirm();
  const checkSession = useCommandSession();
  const row = detail.data;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={detail.refetch} />;
  if (!row) return <LoadingState />;
  if (row.collection_id !== id || row.id !== snapshot)
    return <ErrorState message={t("review.changed")} onRetry={detail.refetch} />;
  return (
    <Stack>
      <PanelHeader
        title={
          row.filename || t("report.versionLabel", { number: row.number, count: row.record_count })
        }
        description={<DateText value={row.created_at} includeTime />}
        actions={
          access?.export &&
          row.export_available && (
            <div className="page-actions">
              {[undefined, ...(row.supplementary_exports ?? [])].map((file) => {
                const filename = file ? file.filename : row.filename;
                const hash = file ? file.sha256 : row.export_sha256;
                return (
                  <Button
                    key={file?.version ?? "primary"}
                    disabled={detail.isFetching}
                    onClick={() =>
                      confirm({
                        title: t("review.downloadTitle"),
                        description: t("review.downloadHint"),
                        confirmLabel: t("report.download"),
                        details: (
                          <DetailList
                            items={[
                              {
                                key: "version",
                                label: t("report.version"),
                                value: t("report.versionLabel", {
                                  number: row.number,
                                  count: row.record_count,
                                }),
                              },
                              ...(filename
                                ? [
                                    {
                                      key: "file",
                                      label: t("review.file"),
                                      value: <span className="break-all">{filename}</span>,
                                    },
                                  ]
                                : []),
                              ...(hash
                                ? [
                                    {
                                      key: "hash",
                                      label: t("report.hash"),
                                      value: <code className="break-all">{hash}</code>,
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        ),
                        onConfirm: () => reporting.download(row, checkSession, file),
                      })
                    }
                  >
                    {t("report.download")} {file?.version}
                  </Button>
                );
              })}
            </div>
          )
        }
      />
      {!!row.issues.length && (
        <>
          <p className="panel-description">{t("review.frozen")}</p>
          <SavedFindings issues={row.issues} />
        </>
      )}
      <ReportReceipts
        snapshot={row}
        refreshing={detail.isFetching}
        reload={() => void detail.refetch()}
      />
    </Stack>
  );
}
