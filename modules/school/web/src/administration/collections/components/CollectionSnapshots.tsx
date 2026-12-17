import type { ReportIssue, ReportReceipt } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reportIssueKey } from "../../../i18n/report-issues";
import { reporting, useReportingActions } from "../api";

function Findings({ issues }: { issues: ReportIssue[] }) {
  const { t } = useTranslation("school");
  const grouped = new Map<string, number>();
  for (const issue of issues) {
    const key = [
      issue.severity === "warning" ? t("report.warning") : t("report.issue"),
      issue.field,
      t(reportIssueKey(issue.code)),
    ]
      .filter(Boolean)
      .join(" / ");
    grouped.set(key, (grouped.get(key) ?? 0) + 1);
  }
  return grouped.size ? (
    <ul>
      {[...grouped].map(([key, count]) => (
        <li key={key}>{t("report.finding", { key, count })}</li>
      ))}
    </ul>
  ) : null;
}

export function CollectionSnapshots({ id }: { id: string }) {
  const { t } = useTranslation("school");
  const list = useQuery(reporting.snapshots(id));
  const [selected, select] = useState("");
  const preview = useMutation({ mutationFn: () => reporting.preview(id) });
  const create = useReportingActions();
  const plan = preview.data;
  const current = selected || list.data?.[0]?.id;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("report.versions")}
        description={t("report.localOnly")}
        actions={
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
        }
      />
      {preview.isError && <ErrorState error={preview.error} />}
      {plan && (
        <div className="ui-stack">
          <strong>
            {t("report.counts", { students: plan.student_count, records: plan.record_count })}
          </strong>
          <Findings issues={plan.issues} />
          {plan.confirmation_available && (
            <div className="page-actions">
              <Button
                isLoading={create.isPending}
                onClick={() =>
                  void create
                    .snapshot(id, { expected_source_revision: plan.source_revision })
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
        </div>
      )}
      {list.isPending ? (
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
  const detail = useQuery(reporting.snapshot(id, snapshot));
  const receipts = useQuery(reporting.receipts(id, snapshot));
  const download = useMutation({ mutationFn: reporting.download });
  const record = useReportingActions();
  const [outcome, setOutcome] = useState<ReportReceipt["reported_outcome"]>();
  const [reference, setReference] = useState("");
  const row = detail.data;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={detail.refetch} />;
  if (!row) return <LoadingState />;
  const hash = row.export_sha256;
  return (
    <div className="ui-stack">
      <PanelHeader
        title={
          row.filename || t("report.versionLabel", { number: row.number, count: row.record_count })
        }
        description={<DateText value={row.created_at} includeTime />}
        actions={
          row.export_available && (
            <Button isLoading={download.isPending} onClick={() => download.mutate(row)}>
              {t("report.download")}
            </Button>
          )
        }
      />
      <Findings issues={row.issues} />
      {download.isError && <ErrorState error={download.error} />}
      {receipts.isError ? (
        <ErrorState error={receipts.error} onRetry={receipts.refetch} />
      ) : (
        receipts.data?.map((item) => (
          <div key={item.id}>
            <strong>
              {t(item.reported_outcome === "accepted" ? "report.accept" : "report.reject")}
            </strong>{" "}
            <DateText value={item.recorded_at} includeTime />
            <p>{item.evidence_reference}</p>
          </div>
        ))
      )}
      {hash && row.export_available && (
        <>
          <PanelHeader title={t("report.receipt")} description={t("report.receiptHint")} />
          <Input readOnly label={t("report.hash")} value={hash} />
          <ChoiceGroup<ReportReceipt["reported_outcome"] | "">
            label={t("report.receipt")}
            disabled={record.isPending}
            value={outcome ?? ""}
            onChange={(v) => {
              if (v) setOutcome(v);
            }}
            options={[
              { value: "accepted", label: t("report.accept") },
              { value: "rejected", label: t("report.reject") },
            ]}
          />
          <Input
            label={t("report.reference")}
            disabled={record.isPending}
            value={reference}
            maxLength={1000}
            onChange={(event) => setReference(event.target.value)}
          />
          {record.isError && <ErrorState error={record.error} />}
          <div className="page-actions">
            <Button
              isLoading={record.isPending}
              disabled={!outcome || !reference.trim()}
              onClick={() => {
                if (outcome)
                  void record
                    .receipt(id, snapshot, {
                      file_sha256: hash,
                      reported_outcome: outcome,
                      evidence_reference: reference.trim(),
                    })
                    .then(() => {
                      setOutcome(undefined);
                      setReference("");
                    })
                    .catch(() => {});
              }}
            >
              {t("report.recordReceipt")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
