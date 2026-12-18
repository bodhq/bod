import type { DocumentRead } from "@bod/api-client";

import {
  addDays,
  Button,
  CommandForm,
  DatePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  Select,
  Textarea,
  TextContent,
  useAuthUser,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";

export function DocumentsView({ institution }: { institution: string }) {
  const { t } = useTranslation("school");
  const query = useQuery(administrationQueries.documents(institution));
  const [form, setForm] = useState<
    { kind: "version" | "approval"; record: DocumentRead } | "new" | null
  >(null);
  const [offset, setOffset] = useState(0);
  if (form && form !== "new" && form.kind === "approval")
    return <ApprovalForm document={form.record} onClose={() => setForm(null)} />;
  if (form)
    return (
      <DocumentForm
        institution={institution}
        previous={form === "new" ? undefined : form.record}
        onClose={() => setForm(null)}
      />
    );
  const rows = query.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("admin.documents")}
        description={t("admin.documentsHint")}
        actions={<Button onClick={() => setForm("new")}>{t("admin.addDocument")}</Button>}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noDocuments")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 30).map((row) => (
            <RecordRow
              key={row.id}
              title={row.title}
              actions={
                <div className="page-actions">
                  <Button
                    variant="secondary"
                    onClick={() => setForm({ kind: "version", record: row })}
                  >
                    {t("admin.newVersion")}
                  </Button>
                  {!row.approval_id && (
                    <Button onClick={() => setForm({ kind: "approval", record: row })}>
                      {t("admin.approve")}
                    </Button>
                  )}
                </div>
              }
            >
              <DetailList
                layout="columns"
                items={[
                  { key: "type", label: t("admin.documentType"), value: row.document_type },
                  { key: "version", label: t("admin.version"), value: row.version_label },
                  {
                    key: "from",
                    label: t("admin.validFrom"),
                    value: <DateText value={row.valid_from} />,
                  },
                  ...(row.valid_to
                    ? [
                        {
                          key: "to",
                          label: t("admin.validTo"),
                          value: <DateText value={addDays(row.valid_to, -1)} />,
                        },
                      ]
                    : []),
                  {
                    key: "approval",
                    label: t("admin.status"),
                    value: t(row.approval_id ? "admin.approved" : "admin.notApproved"),
                  },
                ]}
              />
              <TextContent>{row.source_reference}</TextContent>
              {row.approved_at && <DateText value={row.approved_at} includeTime />}
            </RecordRow>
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
  );
}

function DocumentForm({
  institution,
  previous,
  onClose,
}: {
  institution: string;
  previous?: DocumentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const user = useAuthUser();
  const accounts = useRecordOptions("users");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    title: previous?.title ?? "",
    type: previous?.document_type ?? "",
    version: "",
    source: "",
    owner: previous?.owner_user_id ?? user?.id ?? "",
    from: "",
    to: "",
  });
  return (
    <CommandForm
      recoverable
      title={t(previous ? "admin.newVersion" : "admin.addDocument")}
      values={values}
      onClose={onClose}
      disabled={
        !values.title.trim() ||
        !values.type.trim() ||
        !values.version.trim() ||
        !values.source.trim() ||
        !values.owner ||
        !values.from ||
        (!!values.to && values.to < values.from)
      }
      onSubmit={() =>
        actions.createDocument({
          institution_id: institution,
          document_id: previous?.document_id ?? null,
          title: values.title.trim(),
          document_type: values.type.trim(),
          version_label: values.version.trim(),
          source_reference: values.source.trim(),
          owner_user_id: values.owner,
          valid_from: values.from,
          valid_to: values.to ? addDays(values.to, 1) : null,
        })
      }
    >
      <p>{t("admin.documentsHint")}</p>
      <Input
        required
        maxLength={250}
        label={t("admin.name")}
        value={values.title}
        onChange={(e) => set({ ...values, title: e.target.value })}
      />
      <Input
        required
        disabled={!!previous}
        maxLength={100}
        label={t("admin.documentType")}
        value={values.type}
        onChange={(e) => set({ ...values, type: e.target.value })}
      />
      <Input
        required
        maxLength={100}
        label={t("admin.version")}
        value={values.version}
        onChange={(e) => set({ ...values, version: e.target.value })}
      />
      <Textarea
        required
        maxLength={1000}
        label={t("admin.source")}
        value={values.source}
        onChange={(e) => set({ ...values, source: e.target.value })}
      />
      <Select
        required
        searchable
        label={t("admin.owner")}
        value={values.owner}
        onValueChange={(owner) => set({ ...values, owner })}
      >
        <option value="">{t("admin.choosePerson")}</option>
        {user && !accounts.rows.some((row) => row.id === user.id) && (
          <option value={user.id}>{user.display_name ?? user.username}</option>
        )}
        {accounts.rows
          .filter((row) => row.is_active)
          .map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {rowLabel(row)}
            </option>
          ))}
        {previous?.owner_user_id &&
          previous.owner_user_id !== user?.id &&
          !accounts.rows.some((row) => row.id === previous.owner_user_id) && (
            <option value={previous.owner_user_id}>{t("admin.ownerRecorded")}</option>
          )}
      </Select>
      <div className="ui-form-grid">
        <DatePicker
          required
          label={t("admin.validFrom")}
          value={values.from}
          onChange={(from) => set({ ...values, from })}
        />
        <DatePicker
          label={t("admin.validTo")}
          value={values.to}
          onChange={(to) => set({ ...values, to })}
        />
      </div>
    </CommandForm>
  );
}

function ApprovalForm({ document, onClose }: { document: DocumentRead; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [note, setNote] = useState("");
  return (
    <CommandForm
      recoverable
      title={t("admin.approve")}
      values={note}
      onClose={onClose}
      disabled={!note.trim()}
      onSubmit={() =>
        actions.approveDocument(document.id, {
          expected_revision: document.revision,
          note: note.trim(),
        })
      }
    >
      <p>{document.title}</p>
      <p>{t("admin.documentsHint")}</p>
      <Textarea
        required
        maxLength={1000}
        label={t("admin.approvalNote")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </CommandForm>
  );
}
