import type { DocumentRead } from "@bod/api-client";

import { zApproveDocument, zDocumentCreate } from "@bod/api-client/zod.gen";
import {
  addDays,
  Badge,
  Button,
  CommandForm,
  clampPageOffset,
  DateRangePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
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
import { type ReactNode, useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";

export function DocumentsView({
  institution,
  scope,
  filters,
}: {
  institution: string;
  scope?: string;
  filters?: ReactNode;
}) {
  const { t } = useTranslation("school");
  const query = useQuery(administrationQueries.documents(institution));
  const [form, setForm] = useState<
    { kind: "version" | "approval"; record: DocumentRead } | "new" | null
  >(null);
  const [offset, setOffset] = useState(0);
  const rows = query.data ?? [];
  const start = clampPageOffset(offset, rows.length, 30);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        eyebrow={scope}
        title={t("admin.documents")}
        description={t("admin.documentsHint")}
      />
      <PanelToolbar
        align="end"
        actions={<Button onClick={() => setForm("new")}>{t("admin.addDocument")}</Button>}
      >
        {filters}
      </PanelToolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noDocuments")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + 30).map((row) => (
            <RecordRow
              key={row.id}
              title={row.title}
              badge={
                <Badge kind="status" tone={row.approval_id ? "success" : "neutral"}>
                  {t(row.approval_id ? "admin.approved" : "admin.notApproved")}
                </Badge>
              }
              actions={
                <>
                  <Button
                    variant="secondary"
                    onClick={() => setForm({ kind: "version", record: row })}
                  >
                    {t("admin.newVersion")}
                  </Button>
                  {!row.approval_id && (
                    <Button
                      variant="secondary"
                      onClick={() => setForm({ kind: "approval", record: row })}
                    >
                      {t("admin.approve")}
                    </Button>
                  )}
                </>
              }
            >
              <DetailList
                layout="summary"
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
                    key: "source",
                    label: t("admin.source"),
                    value: <TextContent>{row.source_reference}</TextContent>,
                  },
                  ...(row.approved_at
                    ? [
                        {
                          key: "approval",
                          label: t("admin.approvedAt"),
                          value: <DateText value={row.approved_at} includeTime />,
                        },
                      ]
                    : []),
                ]}
              />
            </RecordRow>
          ))}
        </ul>
      )}
      <MoreRows offset={start} pageSize={30} total={rows.length} onChange={setOffset} />
      {form && form !== "new" && form.kind === "approval" ? (
        <ApprovalForm document={form.record} onClose={() => setForm(null)} />
      ) : (
        form && (
          <DocumentForm
            institution={institution}
            previous={form === "new" ? undefined : form.record}
            onClose={() => setForm(null)}
          />
        )
      )}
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
      presentation="dialog"
      recoverable
      initialFocus={previous ? "title" : "first-control"}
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
      {previous && (
        <DetailList
          layout="summary"
          items={[
            { key: "version", label: t("admin.previousVersion"), value: previous.version_label },
            {
              key: "from",
              label: t("admin.validFrom"),
              value: <DateText value={previous.valid_from} />,
            },
          ]}
        />
      )}
      <Input
        required
        maxLength={zDocumentCreate.shape.title.maxLength ?? undefined}
        label={t("admin.name")}
        value={values.title}
        onChange={(e) => set({ ...values, title: e.target.value })}
      />
      <FormGrid>
        <Input
          required
          disabled={!!previous}
          maxLength={zDocumentCreate.shape.document_type.maxLength ?? undefined}
          label={t("admin.documentType")}
          value={values.type}
          onChange={(e) => set({ ...values, type: e.target.value })}
        />
        <Input
          required
          maxLength={zDocumentCreate.shape.version_label.maxLength ?? undefined}
          label={t("admin.version")}
          value={values.version}
          onChange={(e) => set({ ...values, version: e.target.value })}
        />
      </FormGrid>
      <Textarea
        required
        maxLength={zDocumentCreate.shape.source_reference.maxLength ?? undefined}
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
      <DateRangePicker
        required
        allowOpenEnd
        label={t("admin.period")}
        value={{ from: values.from, to: values.to }}
        onChange={(range) => set({ ...values, ...range })}
      />
    </CommandForm>
  );
}

function ApprovalForm({ document, onClose }: { document: DocumentRead; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [note, setNote] = useState("");
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t("admin.approve")}
      initialFocus="title"
      submitLabel={t("admin.approve")}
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
      <DetailList
        items={[
          {
            key: "name",
            label: t("admin.name"),
            value: <TextContent>{document.title}</TextContent>,
          },
          { key: "version", label: t("admin.version"), value: document.version_label },
          {
            key: "from",
            label: t("admin.validFrom"),
            value: <DateText value={document.valid_from} />,
          },
          ...(document.valid_to
            ? [
                {
                  key: "to",
                  label: t("admin.validTo"),
                  value: <DateText value={addDays(document.valid_to, -1)} />,
                },
              ]
            : []),
          {
            key: "source",
            label: t("admin.source"),
            value: <TextContent>{document.source_reference}</TextContent>,
          },
        ]}
      />
      <p className="panel-description">{t("admin.approvalHint")}</p>
      <Textarea
        required
        maxLength={zApproveDocument.shape.note.maxLength ?? undefined}
        label={t("admin.approvalNote")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </CommandForm>
  );
}
