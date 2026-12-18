import type { CollectionRead, PreflightRead, TestResultRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  schoolInstant,
  Textarea,
  TextContent,
  useAuthStore,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import {
  administrationQueries,
  preflightCollection,
  useSchoolAdministrationActions,
} from "../../api";
import { CollectionSnapshots } from "./CollectionSnapshots";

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
  const validation = useQuery(administrationQueries.validation(collection.id));
  const tests = useQuery(administrationQueries.externalTests(collection.id));
  const [recording, setRecording] = useState(false);
  const [preflight, setPreflight] = useState(false);
  const [offset, setOffset] = useState(0);
  if (recording)
    return <ExternalTestForm collection={collection} onClose={() => setRecording(false)} />;
  if (preflight)
    return <PreflightForm collection={collection.id} onClose={() => setPreflight(false)} />;
  const rows = tests.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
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
        ) : (
          <ul>
            {[...new Map(validation.data.issues.map((issue) => [issue.code, issue])).values()].map(
              (issue) => (
                <li key={issue.code}>{t(collectionIssue(issue.code))}</li>
              ),
            )}
          </ul>
        )}
        <div className="page-actions">
          <Button variant="secondary" onClick={() => setPreflight(true)}>
            {t("admin.checkXml")}
          </Button>
        </div>
      </Panel>
      {collection.profile_id && <CollectionSnapshots key={collection.id} id={collection.id} />}
      <Panel className="ui-stack">
        <PanelHeader
          title={t("admin.externalTests")}
          description={t("admin.externalTestHint")}
          actions={<Button onClick={() => setRecording(true)}>{t("admin.recordTest")}</Button>}
        />
        {tests.isPending ? (
          <LoadingState />
        ) : tests.error ? (
          <ErrorState error={tests.error} onRetry={() => tests.refetch()} />
        ) : !rows.length ? (
          <EmptyState title={t("admin.noTests")} />
        ) : (
          <ul className="ui-plain-list">
            {rows.slice(start, start + 30).map((row) => (
              <TestResult key={row.id} row={row} />
            ))}
          </ul>
        )}
        <Pagination
          offset={start}
          pageSize={30}
          count={rows.slice(start, start + 30).length}
          total={rows.length}
          onChange={setOffset}
        />
      </Panel>
    </div>
  );
}

function TestResult({ row }: { row: TestResultRead }) {
  const { t } = useTranslation("school");
  return (
    <RecordRow title={t(`admin.test.${row.reported_outcome}`)}>
      <DateText value={row.tested_at} includeTime />
      <TextContent>{row.evidence_reference}</TextContent>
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

function ExternalTestForm({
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
      disabled={!/^[0-9a-f]{64}$/.test(values.hash) || !values.evidence.trim() || !validTime}
      onSubmit={() =>
        actions.recordExternalTest(collection.id, {
          collection_revision: collection.revision,
          file_sha256: values.hash,
          reported_outcome: values.outcome,
          evidence_reference: values.evidence.trim(),
          tested_at: time,
        })
      }
    >
      <p>{t("admin.externalTestHint")}</p>
      <Input
        required
        maxLength={64}
        label={t("admin.fileHash")}
        value={values.hash}
        onChange={(event) => set({ ...values, hash: event.target.value.toLowerCase().trim() })}
      />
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

function PreflightForm({ collection, onClose }: { collection: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const [xml, setXml] = useState("");
  const [result, setResult] = useState<PreflightRead | null>(null);
  return (
    <CommandForm
      title={t("admin.checkXml")}
      values={xml}
      onClose={onClose}
      disabled={!xml.trim()}
      submitLabel={t("admin.checkXml")}
      onSubmit={async () => {
        setResult(null);
        const check = () => {
          if (version !== useAuthStore.getState().sessionVersion)
            throw new Error(t("registry.sessionChanged"));
        };
        check();
        const response = await preflightCollection(collection, xml);
        check();
        return response;
      }}
      onSaved={(response) => setResult(response as PreflightRead)}
    >
      <p>{t("admin.xmlHint")}</p>
      <Textarea
        required
        maxLength={1000000}
        label={t("admin.xmlLabel")}
        value={xml}
        onChange={(event) => {
          setXml(event.target.value);
          setResult(null);
        }}
      />
      {result && (
        <div role="status" className="ui-stack">
          <p>{t(result.issue ? `admin.xml.${result.issue}` : "admin.xml.valid")}</p>
          <DetailList
            items={[
              {
                key: "hash",
                label: t("admin.fileHash"),
                value: <code className="break-all">{result.sha256}</code>,
              },
            ]}
          />
        </div>
      )}
    </CommandForm>
  );
}
