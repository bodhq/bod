import type {
  FieldGuidance,
  RegistryStudentRead,
  ReportingRecordRead,
  ReportProfileRead,
} from "@bod/api-client";
import type { Repair } from "../hooks/useCollectionReview";

import {
  CommandForm,
  ContentColumns,
  DatePicker,
  DateRangePicker,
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
  RecordRow,
  Select,
  usePagedRows,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reportIssueKey } from "../../../i18n/report-issues";
import { RevealValue } from "../../../identity/components/RevealValue";
import { registryQueries } from "../../../registry/api";
import { reporting, useReportingActions } from "../api";
import { useReportAccess } from "../hooks/useReportAccess";
import { PersonalIdField, validPersonalId } from "./PersonalIdField";

type Props = { profile: ReportProfileRead; institution: string };
type EditorProps = Props & {
  students: RegistryStudentRead[];
  student: string;
  close: () => void;
  repair?: { part: string; target: Repair; onSaved: () => void };
};
export function studentName(row: RegistryStudentRead) {
  return [row.first_name, row.last_name, row.record_code].filter(Boolean).join(" ");
}

export function ReportingRecords({ profile, institution }: Props) {
  const { t } = useTranslation("school");
  const access = useReportAccess();

  const [student, choose] = useState("");
  const [editing, edit] = useState("");
  const can = usePermissions();
  const directory = can("registry.manage");
  const students = useQuery({ ...registryQueries.students(true), enabled: directory });
  const list = usePagedRows(
    (offset) => reporting.records(profile.id, institution, offset, student),
    50,
  );
  if (directory && students.isError)
    return <ErrorState error={students.error} onRetry={students.refetch} />;
  if (directory && students.isPending) return <LoadingState />;
  const props = {
    profile,
    institution,
    students: directory ? (students.data ?? []) : [],
    student,
    close: () => edit(""),
  };
  if (directory && access?.write && editing === "new") return <RecordEditor {...props} />;
  if (editing) {
    if (access?.write) return <Correction {...props} id={editing} />;
    const row = list.data?.find((item) => item.id === editing);
    if (row) return <RecordDetails row={row} close={props.close} />;
  }
  return (
    <Panel stack>
      <PanelHeader
        title={t("report.records")}
        description={t(access?.write ? "report.recordsHint" : "report.readHint")}
        actions={
          directory &&
          access?.write && (
            <NavigationButton size="default" onClick={() => edit("new")}>
              {t("report.add")}
            </NavigationButton>
          )
        }
      />
      {directory && (
        <Select
          searchable
          label={t("report.student")}
          value={student}
          onValueChange={(value) => {
            choose(value);
          }}
        >
          <option value="">{t("report.all")}</option>
          {students.data?.map((row) => (
            <option key={row.id} value={row.id}>
              {studentName(row)}
            </option>
          ))}
        </Select>
      )}
      {list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.isPending ? (
        <LoadingState />
      ) : !list.data.length ? (
        <EmptyState title={t("report.noRecords")} />
      ) : (
        <ul className="ui-plain-list">
          {list.data.map((row) => (
            <RecordRow
              key={row.id}
              title={row.student_name}
              open={{
                label: t(access?.write ? "review.record" : "report.view"),
                onClick: () => edit(row.id),
              }}
            >
              {t("report.summary", { part: row.school_part, version: row.version })}{" "}
              <DateText value={row.effective_from} />
            </RecordRow>
          ))}
        </ul>
      )}
      <LoadMore {...list.continuation} />
    </Panel>
  );
}

function useRecordLabels() {
  const { t } = useTranslation("school");
  return new Map(
    Object.entries({
      RODC: t("identity.field"),
      DAT_NAROZ: t("identity.birth"),
      POHLAVI: t("identity.sex"),
      TRIDA: t("identity.class"),
      STPR: t("identity.country"),
      OBOR: t("identity.program"),
      ROCNIK: t("identity.grade"),
      STITEK: t("identity.visa"),
      ZAHDAT: t("identity.from"),
      UKONDAT: t("identity.until"),
    }),
  );
}

function RecordDetails({ row, close }: { row: ReportingRecordRead; close: () => void }) {
  const { t } = useTranslation("school");
  const labels = useRecordLabels();
  const items = Object.entries(row.attributes ?? {}).flatMap(([key, value]) =>
    key === "RODC" || !value ? [] : [{ key, label: labels.get(key) ?? key, value }],
  );
  return (
    <Panel stack>
      <PanelHeader
        title={row.student_name}
        actions={
          <NavigationButton size="default" onClick={close}>
            {t("admin.back")}
          </NavigationButton>
        }
      />
      <DetailList
        items={[
          { key: "source", label: t("report.source"), value: row.source_reference },
          ...items,
        ]}
      />
    </Panel>
  );
}

export function ReportRecordRepair({
  profile,
  institution,
  part,
  target,
  close,
  onSaved,
}: Props & {
  part: string;
  target: Repair;
  close: () => void;
  onSaved: () => void;
}) {
  const props: EditorProps = {
    profile,
    institution,
    student: target.student,
    students: [],
    close,
    repair: { part, target, onSaved },
  };
  return target.issue.record_id ? (
    <Correction {...props} id={target.issue.record_id} />
  ) : (
    <RecordEditor {...props} />
  );
}

function Correction({ id, ...props }: EditorProps & { id: string }) {
  const { t } = useTranslation("school");
  const back = (
    <NavigationButton size="default" onClick={props.close}>
      {t(props.repair ? "review.back" : "admin.back")}
    </NavigationButton>
  );
  const detail = useQuery(reporting.record(props.profile.id, id));
  const guidance = useQuery(reporting.guidance(props.profile.id, id));
  if (detail.isError || guidance.isError)
    return (
      <Panel>
        <ErrorState
          error={detail.error ?? guidance.error}
          onRetry={() => {
            void detail.refetch();
            void guidance.refetch();
          }}
        />
        {back}
      </Panel>
    );
  if (detail.isPending || guidance.isPending) return <LoadingState />;
  const record = detail.data;
  const person = props.repair?.target.issue.person_id;
  if (
    record.id !== id ||
    record.profile_id !== props.profile.id ||
    record.institution_id !== props.institution ||
    (props.student && record.student_id !== props.student) ||
    (person && record.person_id !== person) ||
    (props.repair?.part && props.repair.part !== record.school_part) ||
    !record.attributes
  )
    return (
      <Panel>
        <EmptyState title={t("review.changed")} action={back} />
      </Panel>
    );
  return <RecordEditor {...props} previous={detail.data} guidance={guidance.data} />;
}

function RecordEditor({
  profile,
  institution,
  students,
  student,
  close,
  previous,
  repair,
  guidance = [],
}: EditorProps & { previous?: ReportingRecordRead; guidance?: FieldGuidance[] }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [id, choose] = useState(previous?.student_id ?? student);
  const [part, setPart] = useState(previous?.school_part ?? repair?.part ?? "");
  const [from, setFrom] = useState(previous?.effective_from ?? profile.window_start);
  const [to, setTo] = useState(previous?.effective_to ?? "");
  const [reference, setReference] = useState(previous?.source_reference ?? "");
  const [reason, setReason] = useState("");
  const [values, set] = useState(previous?.attributes ?? {});
  const actions = useReportingActions();
  const fields = profile.fields.filter(
    (field) => field.generated === false && typeof field.name === "string",
  );
  const targetField = repair?.target.issue.field;
  const [query, search] = useState(() =>
    fields.some((field) => field.name === targetField) ? (targetField ?? "") : "",
  );
  const labels = useRecordLabels();
  const visibleFields = fields.filter((field) =>
    [labels.get(String(field.name)), field.name, field.code_list]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const hints = new Map(guidance.map((item) => [item.name, item]));
  const identity =
    !!id &&
    /^\d{2}$/.test(part) &&
    !!from &&
    (!to || to >= from) &&
    !!reference.trim() &&
    (!previous || !!reason.trim());
  const attributes = Object.fromEntries(
    fields.flatMap((field) => {
      const key = String(field.name);
      return key in values ? [[key, values[key] ?? null]] : [];
    }),
  );
  const scope = {
    student_id: id,
    institution_id: institution,
    school_part: part,
    effective_from: from,
    effective_to: to || null,
    source_reference: reference.trim(),
    attributes,
  };
  return (
    <CommandForm
      recoverable
      title={previous ? previous.student_name : t("report.add")}
      values={{ scope, reason }}
      onClose={close}
      onSaved={repair?.onSaved}
      disabled={
        !identity ||
        !fields.length ||
        (!!previous && !previous.attributes) ||
        (values.RODC !== previous?.attributes?.RODC && !validPersonalId(values.RODC ?? ""))
      }
      onSubmit={() =>
        actions.record(profile.id, {
          ...scope,
          ...(previous
            ? {
                previous_id: previous.id,
                expected_previous_revision: previous.revision,
                correction_reason: reason.trim(),
              }
            : {}),
        })
      }
      steps={[
        {
          title: t("report.source"),
          complete: identity,
          content: (
            <>
              {!previous && !repair && (
                <Select searchable label={t("report.student")} value={id} onValueChange={choose}>
                  <option value="">{t("report.choose")}</option>
                  {students.map((row) => (
                    <option key={row.id} value={row.id}>
                      {studentName(row)}
                    </option>
                  ))}
                </Select>
              )}
              <Input
                required
                label={t("report.part")}
                readOnly={!!repair?.part}
                value={part}
                inputMode="numeric"
                maxLength={2}
                onChange={(e) => setPart(e.target.value)}
              />
              <DateRangePicker
                required
                allowOpenEnd
                label={t("admin.period")}
                value={{ from, to }}
                onChange={(range) => {
                  setFrom(range.from);
                  setTo(range.to);
                }}
              />
              <Input
                required
                label={t("report.source")}
                value={reference}
                maxLength={1000}
                onChange={(e) => setReference(e.target.value)}
              />
              {previous && (
                <Input
                  required
                  label={t("report.reason")}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              )}
            </>
          ),
        },
        {
          title: t("report.fields"),
          complete: fields.length > 0,
          content: (
            <>
              <p>{t("report.fieldsHint")}</p>
              <Input
                type="search"
                label={t("report.search")}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <NavigationButton size="default" onClick={() => search("")}>
                  {t("review.showFields")}
                </NavigationButton>
              )}
              {!visibleFields.length && <EmptyState title={t("review.noFields")} />}
              <ContentColumns>
                {visibleFields.map((field) => {
                  const key = String(field.name);
                  const hint = hints.get(key);
                  const evidence = hint?.study_evidence;
                  const warnings =
                    hint && "study_warnings" in hint && Array.isArray(hint.study_warnings)
                      ? [
                          ...new Set(
                            hint.study_warnings.filter(
                              (code): code is string => typeof code === "string",
                            ),
                          ),
                        ]
                      : [];
                  const label = [
                    labels.get(key) ?? key,
                    (hint?.required ?? (field.required && !field.allow_blank))
                      ? t("report.required")
                      : null,
                    field.code_list,
                  ]
                    .filter(Boolean)
                    .join(" / ");
                  const change = (value: string) => set({ ...values, [key]: value || null });
                  return (
                    <div key={key} className="ui-stack">
                      {key === "RODC" ? (
                        <>
                          {previous && <p>{t("correction.keepReport")}</p>}
                          {previous &&
                            can("school.identity.verify") &&
                            can("school.identity.reveal") && (
                              <RevealValue field="national_id" student={id} report={previous.id} />
                            )}
                          <PersonalIdField
                            required={!previous}
                            value={values[key] ?? ""}
                            onChange={change}
                          />
                        </>
                      ) : field.type === "date" ? (
                        <DatePicker label={label} value={values[key] ?? ""} onChange={change} />
                      ) : (
                        <Input
                          label={label}
                          value={values[key] ?? ""}
                          maxLength={typeof field.max_length === "number" ? field.max_length : 1000}
                          onChange={(e) => change(e.target.value)}
                        />
                      )}
                      {evidence &&
                        typeof evidence.full_months === "number" &&
                        typeof evidence.touched_months === "number" &&
                        typeof evidence.completed_touched_months === "number" && (
                          <small>
                            {t("report.months", {
                              full: evidence.full_months,
                              touched: evidence.touched_months,
                              completed: evidence.completed_touched_months,
                            })}
                          </small>
                        )}
                      {hint?.condition && <small>{hint.condition}</small>}
                      {!!hint?.issues.length && (
                        <small>
                          {t("report.reviewField", {
                            issues: hint.issues.map((code) => t(reportIssueKey(code))).join(", "),
                          })}
                        </small>
                      )}
                      {warnings.length > 0 && (
                        <div>
                          <small>{t("report.studyCheck")}</small>
                          <ul>
                            {warnings.map((code) => (
                              <li key={code}>{t(reportIssueKey(code))}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {hint?.suggested_value && values[key] !== hint.suggested_value && (
                        <NavigationButton
                          size="inline"
                          onClick={() => change(hint.suggested_value ?? "")}
                        >
                          {t("report.suggested", { value: hint.suggested_value })}
                        </NavigationButton>
                      )}
                    </div>
                  );
                })}
              </ContentColumns>
            </>
          ),
        },
      ]}
    />
  );
}
