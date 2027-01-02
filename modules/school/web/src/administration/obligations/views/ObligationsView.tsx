import type { ObligationRead } from "@bod/api-client";

import { zObligationCreate, zObligationUpdate } from "@bod/api-client/zod.gen";
import {
  addDays,
  Badge,
  Button,
  CommandForm,
  clampPageOffset,
  DatePicker,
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

const statuses = zObligationUpdate.shape.status.options;

export function ObligationsView({
  institution,
  scope,
  filters,
}: {
  institution: string;
  scope?: string;
  filters?: ReactNode;
}) {
  const { t } = useTranslation("school");
  const query = useQuery(administrationQueries.obligations(institution));
  const [form, setForm] = useState<ObligationRead | "new" | null>(null);
  const [offset, setOffset] = useState(0);
  const rows = query.data ?? [];
  const start = clampPageOffset(offset, rows.length, 30);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        eyebrow={scope}
        title={t("admin.obligations")}
        description={t("admin.obligationsHint")}
      />
      <PanelToolbar
        align="end"
        actions={<Button onClick={() => setForm("new")}>{t("admin.addObligation")}</Button>}
      >
        {filters}
      </PanelToolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noObligations")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + 30).map((row) => (
            <RecordRow
              key={row.id}
              title={row.title}
              badge={
                <Badge
                  kind="status"
                  tone={
                    row.status === "accepted"
                      ? "success"
                      : row.status === "in_progress" || row.status === "submitted"
                        ? "info"
                        : "neutral"
                  }
                >
                  {t(`admin.obligation.${row.status}`)}
                </Badge>
              }
              actions={
                <Button variant="secondary" onClick={() => setForm(row)}>
                  {t("admin.updateObligation")}
                </Button>
              }
            >
              <DetailList
                layout="summary"
                items={[
                  { key: "code", label: t("admin.code"), value: row.code },
                  ...(row.deadline
                    ? [
                        {
                          key: "deadline",
                          label: t("admin.deadline"),
                          value: <DateText value={row.deadline} />,
                        },
                      ]
                    : []),
                  {
                    key: "period",
                    label: t("admin.period"),
                    value: (
                      <>
                        <DateText value={row.period_from} />
                        {" – "}
                        <DateText value={addDays(row.period_to, -1)} />
                      </>
                    ),
                  },
                  {
                    key: "source",
                    label: t("admin.source"),
                    value: <TextContent>{row.source_reference}</TextContent>,
                  },
                  ...(row.evidence_reference
                    ? [
                        {
                          key: "evidence",
                          label: t("admin.evidence"),
                          value: <TextContent>{row.evidence_reference}</TextContent>,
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
      {form && (
        <ObligationForm
          institution={institution}
          record={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
        />
      )}
    </Panel>
  );
}

function ObligationForm({
  institution,
  record,
  onClose,
}: {
  institution: string;
  record?: ObligationRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const user = useAuthUser();
  const accounts = useRecordOptions("users");
  const actions = useSchoolAdministrationActions();
  const fields = record ? zObligationUpdate.shape : zObligationCreate.shape;
  const [values, set] = useState({
    code: record?.code ?? "",
    title: record?.title ?? "",
    source: record?.source_reference ?? "",
    from: record?.period_from ?? "",
    to: record ? addDays(record.period_to, -1) : "",
    deadline: record?.deadline ?? "",
    owner: record ? (record.owner_user_id ?? "") : (user?.id ?? ""),
    status: record?.status ?? "planned",
    evidence: record?.evidence_reference ?? "",
    reason: "",
  });
  const proofRequired = values.status === "submitted" || values.status === "accepted";
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(record ? "admin.updateObligation" : "admin.addObligation")}
      values={values}
      onClose={onClose}
      disabled={
        !values.code.trim() ||
        !values.title.trim() ||
        !values.source.trim() ||
        !values.from ||
        !values.to ||
        values.from > values.to ||
        (!!record && (!values.reason.trim() || (proofRequired && !values.evidence.trim())))
      }
      onSubmit={() => {
        const body = {
          code: values.code.trim(),
          title: values.title.trim(),
          source_reference: values.source.trim(),
          period_from: values.from,
          period_to: addDays(values.to, 1),
          deadline: values.deadline || null,
          owner_user_id: values.owner || null,
        };
        return record
          ? actions.updateObligation(record.id, {
              ...body,
              status: values.status,
              evidence_reference: values.evidence.trim() || null,
              reason: values.reason.trim(),
              expected_revision: record.revision,
            })
          : actions.createObligation({ ...body, institution_id: institution });
      }}
    >
      <p className="panel-description">{t("admin.obligationsHint")}</p>
      <FormGrid>
        <Input
          required
          maxLength={fields.title.maxLength ?? undefined}
          label={t("admin.name")}
          value={values.title}
          onChange={(e) => set({ ...values, title: e.target.value })}
        />
        <Input
          required
          maxLength={fields.code.maxLength ?? undefined}
          label={t("admin.code")}
          value={values.code}
          onChange={(e) => set({ ...values, code: e.target.value })}
        />
      </FormGrid>
      <Textarea
        required
        maxLength={fields.source_reference.maxLength ?? undefined}
        label={t("admin.source")}
        value={values.source}
        onChange={(e) => set({ ...values, source: e.target.value })}
      />
      <FormGrid>
        <DateRangePicker
          label={t("admin.period")}
          value={{ from: values.from, to: values.to }}
          onChange={(range) => set({ ...values, ...range })}
        />
        <DatePicker
          label={t("admin.deadline")}
          value={values.deadline}
          onChange={(deadline) => set({ ...values, deadline })}
        />
      </FormGrid>
      <Select
        searchable
        label={t("admin.owner")}
        value={values.owner}
        onValueChange={(owner) => set({ ...values, owner })}
      >
        <option value="">{t("admin.unassigned")}</option>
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
        {record?.owner_user_id &&
          record.owner_user_id !== user?.id &&
          !accounts.rows.some((row) => row.id === record.owner_user_id) && (
            <option value={record.owner_user_id}>{t("admin.ownerRecorded")}</option>
          )}
      </Select>
      {record && (
        <>
          <Select
            label={t("admin.status")}
            value={values.status}
            onValueChange={(status) =>
              set({ ...values, status: status as ObligationRead["status"] })
            }
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {t(`admin.obligation.${value}`)}
              </option>
            ))}
          </Select>
          <Textarea
            required={proofRequired}
            maxLength={
              zObligationUpdate.shape.evidence_reference.unwrap().unwrap().maxLength ?? undefined
            }
            label={t("admin.evidence")}
            value={values.evidence}
            onChange={(e) => set({ ...values, evidence: e.target.value })}
          />
          <Textarea
            required
            maxLength={zObligationUpdate.shape.reason.maxLength ?? undefined}
            label={t("admin.reason")}
            value={values.reason}
            onChange={(e) => set({ ...values, reason: e.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
