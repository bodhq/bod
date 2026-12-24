import type {
  ReceiptRead,
  ReportReceipt,
  BodSchoolRegistryCollectionSnapshotsSnapshotRead as Snapshot,
} from "@bod/api-client";

import {
  ChoiceGroup,
  CommandForm,
  DateText,
  DetailList,
  DisclosureSummary,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  PanelHeader,
  RecordRow,
  Textarea,
  TextContent,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reporting, useReportingActions } from "../api";
import { useReportAccess } from "../hooks/useReportAccess";

export function ReportReceipts({
  snapshot,
  refreshing,
  reload,
}: {
  snapshot: Snapshot;
  refreshing: boolean;
  reload: () => void;
}) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const receipts = useQuery(reporting.receipts(snapshot.collection_id, snapshot.id));
  const [editing, edit] = useState<{ previous?: ReceiptRead; hash: string }>();
  const hash = snapshot.export_sha256;
  const writable = access?.approve && access.export && snapshot.export_available;
  if (receipts.isPending) return <LoadingState />;
  if (receipts.isError) return <ErrorState error={receipts.error} onRetry={receipts.refetch} />;
  const [latest, ...history] = receipts.data;
  const mismatch =
    (latest?.id ?? null) !== (snapshot.reported_ministry_receipt_id ?? null) ||
    receipts.data.some((row) => row.snapshot_id !== snapshot.id || row.file_sha256 !== hash);
  if (mismatch && !editing && (refreshing || receipts.isFetching)) return <LoadingState />;
  if (mismatch && !editing)
    return (
      <ErrorState
        message={t("review.receiptChanged")}
        onRetry={() => {
          reload();
          void receipts.refetch();
        }}
      />
    );
  if (!latest && !writable && !editing) return null;
  const changed =
    mismatch ||
    !snapshot.export_available ||
    editing?.hash !== hash ||
    editing?.previous?.id !== latest?.id;
  return (
    <>
      <PanelHeader
        title={t("report.receipt")}
        description={t("report.receiptHint")}
        actions={
          hash &&
          writable && (
            <NavigationButton
              size="default"
              disabled={refreshing || receipts.isFetching}
              onClick={() => edit({ previous: latest, hash })}
            >
              {t(latest ? "review.correctReceipt" : "report.recordReceipt")}
            </NavigationButton>
          )
        }
      />
      {latest && (
        <ul className="ui-plain-list">
          <Receipt row={latest} />
        </ul>
      )}
      {!!history.length && (
        <details>
          <DisclosureSummary>
            {t("review.receiptHistory", { count: history.length })}
          </DisclosureSummary>
          <ul className="ui-plain-list">
            {history.map((item) => (
              <Receipt key={item.id} row={item} />
            ))}
          </ul>
        </details>
      )}
      {writable && editing && (
        <ReceiptForm
          snapshot={snapshot}
          changed={changed}
          {...editing}
          close={() => edit(undefined)}
        />
      )}
    </>
  );
}

function Receipt({ row }: { row: ReceiptRead }) {
  const { t } = useTranslation("school");
  return (
    <RecordRow
      title={<DateText value={row.recorded_at} includeTime />}
      metadata={
        <ValueText emphasis tone={row.reported_outcome === "accepted" ? "success" : "warning"}>
          {t(row.reported_outcome === "accepted" ? "report.accept" : "report.reject")}
        </ValueText>
      }
    >
      <TextContent>{row.evidence_reference}</TextContent>
      {row.correction_reason && (
        <DetailList
          items={[
            {
              key: "reason",
              label: t("report.reason"),
              value: <TextContent>{row.correction_reason}</TextContent>,
            },
          ]}
        />
      )}
    </RecordRow>
  );
}

function ReceiptForm({
  snapshot,
  previous,
  changed,
  hash,
  close,
}: {
  snapshot: Snapshot;
  previous?: ReceiptRead;
  changed: boolean;
  hash: string;
  close: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useReportingActions();
  const [outcome, setOutcome] = useState<ReportReceipt["reported_outcome"] | "">(
    previous?.reported_outcome ?? "",
  );
  const [reference, setReference] = useState(previous?.evidence_reference ?? "");
  const [reason, setReason] = useState("");
  const unchanged =
    previous &&
    previous.reported_outcome === outcome &&
    previous.evidence_reference === reference.trim();
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      values={{ outcome, reference, reason }}
      title={t(previous ? "review.correctReceipt" : "report.recordReceipt")}
      onClose={close}
      disabled={
        changed || !outcome || !reference.trim() || (!!previous && !reason.trim()) || unchanged
      }
      onSubmit={async () => {
        if (changed || !outcome) return;
        return actions.receipt(snapshot.collection_id, snapshot.id, {
          file_sha256: hash,
          reported_outcome: outcome,
          evidence_reference: reference.trim(),
          ...(previous ? { corrects_id: previous.id, correction_reason: reason.trim() } : {}),
        });
      }}
    >
      <p>
        {snapshot.filename ||
          t("report.versionLabel", { number: snapshot.number, count: snapshot.record_count })}
      </p>
      <DetailList
        items={[
          {
            key: "hash",
            label: t("report.hash"),
            value: <code className="break-all">{hash}</code>,
          },
        ]}
      />
      {changed && <p role="alert">{t("review.receiptChanged")}</p>}
      <ChoiceGroup<ReportReceipt["reported_outcome"] | "">
        label={t("report.receipt")}
        required
        value={outcome}
        onChange={setOutcome}
        options={[
          { value: "accepted", label: t("report.accept") },
          { value: "rejected", label: t("report.reject") },
        ]}
      />
      <Input
        required
        label={t("report.reference")}
        value={reference}
        maxLength={1000}
        onChange={(e) => setReference(e.target.value)}
      />
      {previous && (
        <Textarea
          required
          label={t("report.reason")}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          description={t("review.receiptReason")}
        />
      )}
    </CommandForm>
  );
}
