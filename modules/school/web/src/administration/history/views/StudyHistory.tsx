import type { StudyEventRead } from "@bod/api-client";

import {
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
  RecordPicker,
  RecordRow,
  Select,
  Textarea,
  TextContent,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";

const eventTypes = [
  "started",
  "transfer_in",
  "transfer_out",
  "interrupted",
  "resumed",
  "field_changed",
  "form_changed",
  "ended",
] as const;

export function StudyHistory({ institution }: { institution: string }) {
  const { t } = useTranslation("school");
  const params = useSearchParams();
  const [student, setStudent] = useState(() => params.get("registryStudent") ?? "");
  const [form, setForm] = useState<StudyEventRead | "new" | null>(null);
  const [offset, setOffset] = useState(0);
  const query = useQuery(administrationQueries.studyEvents(student, institution));
  if (form && student)
    return (
      <StudyEventForm
        student={student}
        institution={institution}
        previous={form === "new" ? undefined : form}
        onClose={() => setForm(null)}
      />
    );
  const rows = query.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("admin.studyHistory")}
        description={t("admin.studyHint")}
        actions={
          student && <Button onClick={() => setForm("new")}>{t("admin.addStudyEvent")}</Button>
        }
      />
      <RecordPicker
        resource="registry_students"
        label={t("admin.student")}
        value={student ? [student] : []}
        onChange={(ids) => {
          setStudent(ids[0] ?? "");
          setOffset(0);
        }}
      />
      {!student ? (
        <EmptyState title={t("admin.chooseStudent")} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noStudyEvents")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 30).map((row) => (
            <RecordRow
              key={row.id}
              title={t(`admin.study.${row.event_type}`)}
              actions={
                !row.superseded && (
                  <Button variant="secondary" onClick={() => setForm(row)}>
                    {t("admin.correctEvent")}
                  </Button>
                )
              }
            >
              <DetailList
                layout="columns"
                items={[
                  {
                    key: "date",
                    label: t("admin.effectiveOn"),
                    value: <DateText value={row.effective_on} />,
                  },
                  {
                    key: "state",
                    label: t("admin.status"),
                    value: t(row.superseded ? "admin.superseded" : "admin.currentRecord"),
                  },
                  ...(row.field_code
                    ? [{ key: "field", label: t("admin.fieldCode"), value: row.field_code }]
                    : []),
                  ...(row.form_code
                    ? [{ key: "form", label: t("admin.formCode"), value: row.form_code }]
                    : []),
                ]}
              />
              {row.source_reference && <TextContent>{row.source_reference}</TextContent>}
              {row.correction_reason && <TextContent>{row.correction_reason}</TextContent>}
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

function StudyEventForm({
  student,
  institution,
  previous,
  onClose,
}: {
  student: string;
  institution: string;
  previous?: StudyEventRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({
    type: previous?.event_type ?? "started",
    date: previous?.effective_on ?? "",
    reasonCode: previous?.reason_code ?? "",
    field: previous?.field_code ?? "",
    form: previous?.form_code ?? "",
    source: previous?.source_reference ?? "",
    correction: "",
  });
  return (
    <CommandForm
      recoverable
      title={t(previous ? "admin.correctEvent" : "admin.addStudyEvent")}
      values={values}
      onClose={onClose}
      disabled={!values.date || (!!previous && !values.correction.trim())}
      onSubmit={() =>
        actions.createStudyEvent({
          student_id: student,
          institution_id: institution,
          event_type: values.type,
          effective_on: values.date,
          reason_code: values.reasonCode.trim() || null,
          field_code: values.field.trim() || null,
          form_code: values.form.trim() || null,
          source_reference: values.source.trim() || null,
          corrects_event_id: previous?.id ?? null,
          expected_corrected_revision: previous?.revision ?? null,
          correction_reason: previous ? values.correction.trim() : null,
        })
      }
    >
      <p>{t("admin.studyHint")}</p>
      <Select
        label={t("admin.eventType")}
        value={values.type}
        onValueChange={(type) => {
          if (eventTypes.some((value) => value === type))
            set({ ...values, type: type as typeof values.type });
        }}
      >
        {eventTypes.map((type) => (
          <option key={type} value={type}>
            {t(`admin.study.${type}`)}
          </option>
        ))}
      </Select>
      <DatePicker
        required
        label={t("admin.effectiveOn")}
        value={values.date}
        onChange={(date) => set({ ...values, date })}
      />
      <Input
        maxLength={100}
        label={t("admin.reasonCode")}
        value={values.reasonCode}
        onChange={(e) => set({ ...values, reasonCode: e.target.value })}
      />
      <Input
        maxLength={100}
        label={t("admin.fieldCode")}
        value={values.field}
        onChange={(e) => set({ ...values, field: e.target.value })}
      />
      <Input
        maxLength={100}
        label={t("admin.formCode")}
        value={values.form}
        onChange={(e) => set({ ...values, form: e.target.value })}
      />
      <Textarea
        maxLength={1000}
        label={t("admin.source")}
        value={values.source}
        onChange={(e) => set({ ...values, source: e.target.value })}
      />
      {previous && (
        <Textarea
          required
          maxLength={1000}
          label={t("admin.reason")}
          value={values.correction}
          onChange={(e) => set({ ...values, correction: e.target.value })}
        />
      )}
    </CommandForm>
  );
}
