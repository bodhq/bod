import type { CollectionRead, TestResultRead } from "@bod/api-client";

import {
  ChoiceGroup,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  Stack,
  schoolInstant,
  Textarea,
  TextContent,
  usePagedRows,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";
import { reporting } from "../api";
import { fileChecksum, matchingExports } from "../file-checksum";
import { useCollectionReview } from "../hooks/useCollectionReview";
import { useReportAccess } from "../hooks/useReportAccess";
import { CollectionSnapshots } from "./CollectionSnapshots";
import { PreflightForm } from "./PreflightForm";
import { ReportRepair } from "./ReportRepair";

export function collectionStatusKey({ status }: CollectionRead) {
  if (status === "invalid") return "admin.collectionInvalid";
  if (status === "validated") return "admin.collectionValidated";
  return "admin.collectionPreparing";
}

function collectionIssue(code: string) {
  switch (code) {
    case "code_lists_missing":
    case "code_lists_unverified":
    case "student_data_not_checked":
    case "export_format_unavailable":
      return `admin.issue.${code}` as const;
    default:
      return "admin.issue.review";
  }
}

export function CollectionDetail({
  collection,
  onClose,
}: {
  collection: CollectionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const review = useCollectionReview(collection.id);
  const validation = useQuery(administrationQueries.validation(collection.id));
  const tests = usePagedRows((offset) =>
    administrationQueries.externalTests(access?.history ? collection.id : "", offset),
  );
  const [recording, setRecording] = useState(false);
  const [preflight, setPreflight] = useState(false);
  if (access?.approve && review.repair && (review.repair.source === "study" || access.write))
    return <ReportRepair collection={collection} target={review.repair} review={review} />;
  if (access?.approve && recording)
    return <ExternalTestForm collection={collection} onClose={() => setRecording(false)} />;
  if (preflight)
    return <PreflightForm collection={collection.id} onClose={() => setPreflight(false)} />;
  const rows = tests.data ?? [];
  return (
    <Stack>
      <Panel stack>
        <PanelHeader
          title={collection.collection_code}
          description={t("admin.collectionsHint")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {t("admin.back")}
            </NavigationButton>
          }
        />
        <DetailList
          items={[
            {
              key: "date",
              label: t("admin.referenceDate"),
              value: <DateText value={collection.reference_date} />,
            },
            { key: "state", label: t("admin.status"), value: t(collectionStatusKey(collection)) },
          ]}
        />
        {validation.isPending ? (
          <LoadingState />
        ) : validation.error ? (
          <ErrorState error={validation.error} onRetry={() => validation.refetch()} />
        ) : validation.data.issues.length ? (
          <ul>
            {[...new Map(validation.data.issues.map((issue) => [issue.code, issue])).values()].map(
              (issue) => (
                <li key={issue.code}>{t(collectionIssue(issue.code))}</li>
              ),
            )}
          </ul>
        ) : null}
        <div className="page-actions">
          <NavigationButton size="default" onClick={() => setPreflight(true)}>
            {t("admin.checkXml")}
          </NavigationButton>
        </div>
      </Panel>
      {collection.profile_id && (access?.history || access?.approve) && (
        <CollectionSnapshots key={collection.id} id={collection.id} review={review} />
      )}
      {(access?.history || access?.approve) && (
        <Panel stack>
          <PanelHeader
            title={t("admin.externalTests")}
            description={t("admin.externalTestHint")}
            actions={
              access?.approve && (
                <NavigationButton size="default" onClick={() => setRecording(true)}>
                  {t("admin.recordTest")}
                </NavigationButton>
              )
            }
          />
          {!access?.history ? null : tests.isPending ? (
            <LoadingState />
          ) : tests.error ? (
            <ErrorState error={tests.error} onRetry={() => tests.refetch()} />
          ) : !rows.length ? (
            <EmptyState title={t("admin.noTests")} />
          ) : (
            <ul className="ui-plain-list">
              {rows.map((row) => (
                <TestResult key={row.id} row={row} />
              ))}
            </ul>
          )}
          {access?.history && tests.isSuccess && <LoadMore {...tests.continuation} />}
        </Panel>
      )}
    </Stack>
  );
}

function TestResult({ row }: { row: TestResultRead }) {
  const { t } = useTranslation("school");
  return (
    <RecordRow title={t(`admin.test.${row.reported_outcome}`)}>
      <DateText value={row.tested_at} includeTime />
      <TextContent>{row.evidence_reference}</TextContent>
      {(row.snapshot_revision || row.collection_revision) && (
        <details>
          <DisclosureSummary>{t("report.revisions")}</DisclosureSummary>
          {row.collection_revision && (
            <p>
              {t("report.collectionRevision")}{" "}
              <code className="break-all">{row.collection_revision}</code>
            </p>
          )}
          {row.snapshot_revision && (
            <p>
              {t("report.snapshotRevision")}{" "}
              <code className="break-all">{row.snapshot_revision}</code>
            </p>
          )}
        </details>
      )}
      <DetailList
        items={[
          {
            key: "hash",
            label: t("admin.fileHash"),
            value: <code className="break-all">{row.file_sha256}</code>,
          },
        ]}
      />
    </RecordRow>
  );
}

export function ExternalTestForm({
  collection,
  onClose,
}: {
  collection: CollectionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    hash: "",
    outcome: "inconclusive" as "passed" | "failed" | "inconclusive",
    evidence: "",
    time: "",
  });
  const access = useReportAccess();
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState(false);
  const validHash = /^[0-9a-f]{64}$/.test(values.hash);
  const compare = !!(access?.history && collection.profile_id && validHash);
  const versions = useQuery({ ...reporting.snapshots(collection.id), enabled: compare });
  const [picked, setPicked] = useState("");
  const matches =
    compare && versions.isSuccess
      ? versions.data.flatMap((row) =>
          row.collection_id === collection.id ? matchingExports(row, values.hash) : [],
        )
      : undefined;
  const selected =
    matches?.length === 1 ? matches[0] : matches?.find((entry) => entry.key === picked);
  async function identify(file: File) {
    setPicked("");
    setReadError(false);
    setReading(true);
    set((old) => ({ ...old, hash: "" }));
    try {
      if (!file.size || file.size > 20_000_000) {
        setReadError(true);
        return;
      }
      const hash = await fileChecksum(file);
      set((old) => ({ ...old, hash }));
    } catch {
      setReadError(true);
    } finally {
      setReading(false);
    }
  }
  let time = "";
  try {
    time = schoolInstant(values.time);
  } catch {
    time = "";
  }
  const validTime = !!time && Date.parse(time) <= Date.now();
  return (
    <CommandForm
      recoverable
      title={t("admin.recordTest")}
      values={values}
      onClose={onClose}
      busy={reading}
      disabled={
        !validHash ||
        (compare && (versions.isFetching || !selected)) ||
        !values.evidence.trim() ||
        !validTime
      }
      onSubmit={() =>
        actions.recordExternalTest(collection.id, {
          collection_revision: collection.revision,
          file_sha256: values.hash,
          ...(selected && (selected.fileType || (matches?.length ?? 0) > 1)
            ? { snapshot_revision: selected.revision }
            : {}),
          ...(selected?.fileType ? { file_type: selected.fileType } : {}),
          reported_outcome: values.outcome,
          evidence_reference: values.evidence.trim(),
          tested_at: time,
        })
      }
    >
      <p>{t("admin.externalTestHint")}</p>
      <Input
        ref={picker}
        type="file"
        accept=".xml,application/xml,text/xml"
        label={t("admin.testFile")}
        description={t("admin.testFileHint")}
        error={readError && t("admin.hashFailed")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void identify(file);
          else {
            setReadError(false);
            set({ ...values, hash: "" });
          }
        }}
      />
      <Input
        required
        maxLength={64}
        label={t("admin.fileHash")}
        value={values.hash}
        onChange={(event) => {
          setReadError(false);
          setPicked("");
          if (picker.current) picker.current.value = "";
          set({ ...values, hash: event.target.value.toLowerCase().trim() });
        }}
      />
      {compare &&
        (versions.isFetching ? (
          <LoadingState layout="inline" />
        ) : versions.isError ? (
          <ErrorState error={versions.error} onRetry={versions.refetch} />
        ) : matches && matches.length > 1 ? (
          <Select
            required
            label={t("report.version")}
            value={selected?.key ?? ""}
            onValueChange={setPicked}
          >
            <option value="">{t("admin.pickSnapshot")}</option>
            {matches.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {[entry.number, entry.fileType].filter(Boolean).join(" ")}
              </option>
            ))}
          </Select>
        ) : matches?.length ? (
          <p role="status">
            {t("admin.hashMatches", {
              versions: [selected?.number, selected?.fileType].filter(Boolean).join(" "),
            })}
          </p>
        ) : (
          <ErrorState message={t("admin.hashMismatch")} onRetry={versions.refetch} />
        ))}

      <ChoiceGroup
        label={t("admin.testOutcome")}
        value={values.outcome}
        onChange={(outcome) => set({ ...values, outcome })}
        options={(["passed", "failed", "inconclusive"] as const).map((value) => ({
          value,
          label: t(`admin.test.${value}`),
        }))}
      />
      <DateTimePicker
        required
        label={t("admin.testedAt")}
        value={values.time}
        onChange={(value) => set({ ...values, time: value })}
      />
      {values.time && !validTime && <p role="alert">{t("admin.pastTime")}</p>}
      <Textarea
        required
        maxLength={1000}
        label={t("admin.evidence")}
        value={values.evidence}
        onChange={(event) => set({ ...values, evidence: event.target.value })}
      />
    </CommandForm>
  );
}
