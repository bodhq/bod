import type { IncidentRead } from "@bod/api-client";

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
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  Select,
  schoolInstant,
  Textarea,
  TextContent,
  useAuthUser,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { administrationQueries, useSchoolAdministrationActions } from "../../api";

export function IncidentsView() {
  const { t } = useTranslation("school");
  const accounts = useRecordOptions("users", "person_id");
  const user = useAuthUser();
  const [kind, setKind] = useState<"student" | "employee">("student");
  const [form, setForm] = useState<IncidentRead | "new" | null>(null);
  const [offset, setOffset] = useState(0);
  const query = useQuery(administrationQueries.incidents(kind));
  const rows = query.data ?? [];
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  if (form === "new") return <IncidentForm kind={kind} onClose={() => setForm(null)} />;
  if (form) return <AssessmentForm incident={form} onClose={() => setForm(null)} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("admin.incidents")}
        description={t("admin.incidentsHint")}
        actions={<Button onClick={() => setForm("new")}>{t("admin.addIncident")}</Button>}
      />
      <ChoiceGroup
        variant="filter"
        label={t("admin.personKind")}
        value={kind}
        onChange={(value) => {
          setKind(value);
          setOffset(0);
        }}
        options={[
          { value: "student", label: t("admin.students") },
          { value: "employee", label: t("admin.employees") },
        ]}
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noIncidents")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 30).map((row) => {
            const account = accounts.rows.find((item) => item.id === row.person_id);
            const name = account
              ? rowLabel(account)
              : row.person_id === user?.person_id
                ? (user.display_name ?? user.username)
                : t("admin.personUnavailable");
            return (
              <RecordRow
                key={row.id}
                title={name}
                actions={
                  <Button variant="secondary" onClick={() => setForm(row)}>
                    {t("admin.assess")}
                  </Button>
                }
              >
                <DetailList
                  layout="columns"
                  items={[
                    {
                      key: "date",
                      label: t("admin.occurred"),
                      value: <DateText value={row.occurred_at} includeTime />,
                    },
                    { key: "location", label: t("admin.location"), value: row.location },
                    {
                      key: "assessment",
                      label: t("admin.assessment"),
                      value: t(`admin.assessment.${row.report_assessment}`),
                    },
                  ]}
                />
                {row.assessment_reason && <TextContent>{row.assessment_reason}</TextContent>}
                {row.assessed_at && <DateText value={row.assessed_at} includeTime />}
              </RecordRow>
            );
          })}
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

function IncidentForm({ kind, onClose }: { kind: "student" | "employee"; onClose: () => void }) {
  const { t } = useTranslation("school");
  const user = useAuthUser();
  const accounts = useRecordOptions("users", "person_id");
  const actions = useSchoolAdministrationActions();
  const [values, set] = useState({ person: "", time: "", location: "" });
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
      title={t("admin.addIncident")}
      values={values}
      onClose={onClose}
      disabled={!values.person || !validTime || !values.location.trim()}
      onSubmit={() =>
        actions.createIncident({
          person_id: values.person,
          person_kind: kind,
          occurred_at: time,
          location: values.location.trim(),
        })
      }
    >
      <p>{t("admin.incidentsHint")}</p>
      <p>
        {t("admin.personKind")}
        {": "}
        {t(kind === "student" ? "admin.students" : "admin.employees")}
      </p>
      <Select
        required
        searchable
        label={t("admin.person")}
        value={values.person}
        onValueChange={(person) => set({ ...values, person })}
      >
        <option value="">{t("admin.choosePerson")}</option>
        {accounts.allowed
          ? accounts.rows.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {rowLabel(row)}
              </option>
            ))
          : user?.person_id && (
              <option value={user.person_id}>{user.display_name ?? user.username}</option>
            )}
      </Select>
      {!accounts.allowed && <p>{t("admin.personChoicesLimited")}</p>}
      {accounts.error && <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />}
      <DateTimePicker
        required
        label={t("admin.occurred")}
        value={values.time}
        onChange={(value) => set({ ...values, time: value })}
      />
      {values.time && !validTime && <p role="alert">{t("admin.pastTime")}</p>}
      <Input
        required
        maxLength={500}
        label={t("admin.location")}
        value={values.location}
        onChange={(e) => set({ ...values, location: e.target.value })}
      />
    </CommandForm>
  );
}

function AssessmentForm({ incident, onClose }: { incident: IncidentRead; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [assessment, setAssessment] = useState(incident.report_assessment);
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      recoverable
      title={t("admin.assess")}
      values={{ assessment, reason }}
      onClose={onClose}
      disabled={!reason.trim()}
      onSubmit={() =>
        actions.assessIncident(incident.id, {
          report_assessment: assessment,
          reason: reason.trim(),
          expected_revision: incident.revision,
        })
      }
    >
      <p>{t("admin.incidentsHint")}</p>
      <DetailList
        items={[
          {
            key: "date",
            label: t("admin.occurred"),
            value: <DateText value={incident.occurred_at} includeTime />,
          },
          { key: "place", label: t("admin.location"), value: incident.location },
        ]}
      />
      <ChoiceGroup
        label={t("admin.assessment")}
        value={assessment}
        onChange={setAssessment}
        options={[
          { value: "undetermined", label: t("admin.assessment.undetermined") },
          { value: "not_required", label: t("admin.assessment.not_required") },
          { value: "required", label: t("admin.assessment.required") },
        ]}
      />
      <Textarea
        required
        maxLength={1000}
        label={t("admin.reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </CommandForm>
  );
}
