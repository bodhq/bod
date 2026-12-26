import type { StudyEventRead } from "@bod/api-client";

import {
  Checkbox,
  CommandForm,
  DatePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordPicker,
  RecordRow,
  Select,
  Textarea,
  usePagedRows,
  useSearchParams,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";
import { StudyTransfer } from "../components/StudyTransfer";
import { studyLinks } from "../study-links";
import { compareEvents, eventTypes, type TransferEvent } from "../study-transfer";

// pro historii studia vybraneho zaka, odlis platnost od data zapisu.
export function StudyHistory({
  institution,
  review,
}: {
  institution: string;
  review?: {
    student: string;
    events: ReadonlySet<string>;
    onSaved: () => void;
    onClose: () => void;
  };
}) {
  const { t } = useTranslation("school");
  const params = useSearchParams();
  const [selected, setStudent] = useState(() => params.get("registryStudent") ?? "");
  const [form, setForm] = useState<StudyEventRead | "new" | null>(null);
  const student = review?.student ?? selected;
  const [batch, setBatch] = useState<{
    student: string;
    institution: string;
    events: TransferEvent[];
  }>();
  const [prefill, prepare] = useState<TransferEvent>();
  const events =
    batch?.student === student && batch.institution === institution ? batch.events : [];
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const query = usePagedRows((offset) =>
    administrationQueries.studyEvents(student, institution, includeSuperseded, offset),
  );
  const rows = query.data ?? [];
  const complete =
    !query.isFetching &&
    query.isSuccess &&
    !query.continuation.hasMore &&
    !query.continuation.failed &&
    !query.continuation.pending;
  const ready =
    complete &&
    includeSuperseded &&
    rows.every((row) => row.student_id === student && row.institution_id === institution);
  const draft = prefill && events.includes(prefill) ? prefill : undefined;
  if ((form || draft) && student)
    return (
      <StudyEventForm
        student={student}
        institution={institution}
        previous={form && form !== "new" ? form : undefined}
        initial={draft}
        blocked={!!draft && (!ready || compareEvents([draft], rows)[0] !== "missing")}
        onClose={() => {
          setForm(null);
          prepare(undefined);
        }}
        onSaved={review?.onSaved}
      />
    );
  const links = studyLinks(rows, student, institution, complete);
  const related = rows.filter((row) => review?.events.has(row.id) && !row.superseded);
  const missing = (review?.events.size ?? 0) - related.length;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("admin.studyHistory")}
        description={t("admin.studyHint")}
        actions={
          <>
            {review && (
              <NavigationButton size="default" onClick={review.onClose}>
                {t("review.back")}
              </NavigationButton>
            )}
            {student && query.isSuccess && (
              <NavigationButton size="default" onClick={() => setForm("new")}>
                {t("admin.addStudyEvent")}
              </NavigationButton>
            )}
          </>
        }
      />
      {!review && (
        <RecordPicker
          resource="registry_students"
          label={t("admin.student")}
          value={student ? [student] : []}
          onChange={(ids) => {
            setBatch(undefined);
            prepare(undefined);
            setStudent(ids[0] ?? "");
            setIncludeSuperseded(false);
          }}
        />
      )}
      {student && !review && (
        <StudyTransfer
          key={JSON.stringify([student, institution])}
          student={student}
          institution={institution}
          rows={rows}
          open={!!events.length}
          events={events}
          ready={ready}
          prepare={prepare}
          replace={(items) => {
            setBatch(items.length ? { student, institution, events: items } : undefined);
            if (items.length) setIncludeSuperseded(true);
          }}
        />
      )}
      {student && (
        <Checkbox
          label={t("review.includeSuperseded")}
          checked={includeSuperseded}
          onChange={(e) => setIncludeSuperseded(e.target.checked)}
        />
      )}
      {query.isSuccess && query.continuation.hasMore && (
        <p className="panel-description">{t("review.loadFullHistory")}</p>
      )}
      {query.isSuccess && missing > 0 && (
        <p role="status">
          {query.continuation.hasMore
            ? t("review.moreEvents", { count: missing })
            : t("review.studyChanged")}
        </p>
      )}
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
          {rows.map((row) => {
            const link = links.get(row.id);
            return (
              <RecordRow
                key={row.id}
                title={t(`admin.study.${row.event_type}`)}
                metadata={
                  <>
                    {review?.events.has(row.id) && (
                      <ValueText emphasis tone="info">
                        {t("review.relatedEvent")}
                      </ValueText>
                    )}
                    <ValueText emphasis tone={row.superseded ? "neutral" : "success"}>
                      {t(row.superseded ? "admin.superseded" : "admin.currentRecord")}
                    </ValueText>
                  </>
                }
                actions={
                  !row.superseded && (
                    <NavigationButton size="default" onClick={() => setForm(row)}>
                      {t("admin.correctEvent")}
                    </NavigationButton>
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
                    ...(link?.start
                      ? [
                          {
                            key: "start",
                            label: t("review.breakStart"),
                            value: <DateText value={link.start} />,
                          },
                        ]
                      : []),
                    ...(link?.months
                      ? [
                          {
                            key: "months",
                            label: t("review.months"),
                            value: t("review.periodMonths", link.months),
                          },
                        ]
                      : []),
                    ...(link?.months?.total !== undefined
                      ? [
                          {
                            key: "total",
                            label: t("review.totalMonths"),
                            value: String(link.months.total),
                          },
                        ]
                      : []),
                    ...(row.reason_code
                      ? [{ key: "reason", label: t("admin.reasonCode"), value: row.reason_code }]
                      : []),
                    ...(row.field_code
                      ? [{ key: "field", label: t("admin.fieldCode"), value: row.field_code }]
                      : []),
                    ...(row.form_code
                      ? [{ key: "form", label: t("admin.formCode"), value: row.form_code }]
                      : []),
                    ...(row.source_reference
                      ? [{ key: "source", label: t("admin.source"), value: row.source_reference }]
                      : []),
                    ...(row.correction_reason
                      ? [
                          {
                            key: "correction",
                            label: t("admin.reason"),
                            value: row.correction_reason,
                          },
                        ]
                      : []),
                  ]}
                />
                {link?.months?.overLimit && (
                  <ValueText tone="warning">{t("review.longBreak")}</ValueText>
                )}
                {link?.warning && <ValueText tone="warning">{t(link.warning)}</ValueText>}
              </RecordRow>
            );
          })}
        </ul>
      )}
      {student && query.isSuccess && <LoadMore {...query.continuation} />}
    </Panel>
  );
}

function StudyEventForm({
  student,
  institution,
  previous,
  initial,
  blocked,
  onClose,
  onSaved,
}: {
  student: string;
  institution: string;
  previous?: StudyEventRead;
  initial?: TransferEvent;
  blocked: boolean;
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const source = previous ?? initial;
  const [values, set] = useState({
    type: source?.event_type ?? "started",
    date: source?.effective_on ?? "",
    reasonCode: source?.reason_code ?? "",
    field: source?.field_code ?? "",
    form: source?.form_code ?? "",
    source: source?.source_reference ?? "",
    correction: "",
  });
  return (
    <CommandForm
      recoverable
      title={t(previous ? "admin.correctEvent" : "admin.addStudyEvent")}
      values={values}
      onClose={onClose}
      onSaved={onSaved}
      disabled={
        blocked ||
        (!!initial &&
          (!values.source.trim() ||
            (values.type === "field_changed" && !values.field.trim()) ||
            (values.type === "form_changed" && !values.form.trim()))) ||
        !values.date ||
        (!!previous && !values.correction.trim())
      }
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
      {initial && <p role="status">{t(blocked ? "transfer.blocked" : "transfer.review")}</p>}
      <div className="ui-form-grid" data-layout="filters">
        <Select
          disabled={!!initial}
          label={t("admin.eventType")}
          value={values.type}
          onValueChange={(type) => {
            const selected = eventTypes.find((value) => value === type);
            if (selected) set({ ...values, type: selected });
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
          disabled={!!initial}
          label={t("admin.effectiveOn")}
          value={values.date}
          onChange={(date) => set({ ...values, date })}
        />
      </div>
      <div className="ui-form-grid" data-layout="filters">
        <Input
          maxLength={100}
          label={t("admin.reasonCode")}
          value={values.reasonCode}
          onChange={(e) => set({ ...values, reasonCode: e.target.value })}
        />
        <Input
          maxLength={100}
          required={!!initial && values.type === "field_changed"}
          label={t("admin.fieldCode")}
          value={values.field}
          onChange={(e) => set({ ...values, field: e.target.value })}
        />
        <Input
          maxLength={100}
          required={!!initial && values.type === "form_changed"}
          label={t("admin.formCode")}
          value={values.form}
          onChange={(e) => set({ ...values, form: e.target.value })}
        />
      </div>
      {values.type === "field_changed" && !values.field.trim() && (
        <p role="status">{t("review.checkField")}</p>
      )}
      {values.type === "form_changed" && !values.form.trim() && (
        <p role="status">{t("review.checkForm")}</p>
      )}
      <Textarea
        maxLength={1000}
        required={!!initial}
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
