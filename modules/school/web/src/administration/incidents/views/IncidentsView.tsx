import type { IncidentRead } from "@bod/api-client";

import {
  Badge,
  Button,
  ChoiceGroup,
  CommandForm,
  clampPageOffset,
  DateText,
  DateTimePicker,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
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

import { schoolLimits as limits } from "../../../limits";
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
  const personName = (id: string) => {
    const account = accounts.rows.find((item) => item.id === id);
    if (account) return rowLabel(account);
    return id === user?.person_id
      ? (user.display_name ?? user.username)
      : t("admin.personUnavailable");
  };
  const start = clampPageOffset(offset, rows.length, 30);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("admin.incidents")}
        description={t("admin.incidentsHint")}
      />
      <PanelToolbar
        align="end"
        actions={<Button onClick={() => setForm("new")}>{t("admin.addIncident")}</Button>}
      >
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
      </PanelToolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("admin.noIncidents")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + 30).map((row) => {
            const name = personName(row.person_id);
            return (
              <RecordRow
                key={row.id}
                title={name}
                badge={
                  <Badge
                    kind="status"
                    tone={
                      row.report_assessment === "required"
                        ? "warning"
                        : row.report_assessment === "undetermined"
                          ? "info"
                          : "neutral"
                    }
                  >
                    {t(`admin.assessment.${row.report_assessment}`)}
                  </Badge>
                }
                actions={
                  <Button variant="secondary" onClick={() => setForm(row)}>
                    {t("admin.assess")}
                  </Button>
                }
              >
                <DetailList
                  layout="summary"
                  items={[
                    {
                      key: "date",
                      label: t("admin.occurred"),
                      value: <DateText value={row.occurred_at} includeTime />,
                    },
                    { key: "location", label: t("admin.location"), value: row.location },
                    ...(row.assessed_at
                      ? [
                          {
                            key: "assessed",
                            label: t("admin.assessedAt"),
                            value: <DateText value={row.assessed_at} includeTime />,
                          },
                        ]
                      : []),
                  ]}
                />
                {row.assessment_reason && <TextContent>{row.assessment_reason}</TextContent>}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <MoreRows offset={start} pageSize={30} total={rows.length} onChange={setOffset} />
      {form === "new" ? (
        <IncidentForm kind={kind} onClose={() => setForm(null)} />
      ) : (
        form && (
          <AssessmentForm
            person={personName(form.person_id)}
            incident={form}
            onClose={() => setForm(null)}
          />
        )
      )}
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
      presentation="dialog"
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
        maxLength={limits.incidentLocation}
        label={t("admin.location")}
        value={values.location}
        onChange={(e) => set({ ...values, location: e.target.value })}
      />
    </CommandForm>
  );
}

function AssessmentForm({
  incident,
  person,
  onClose,
}: {
  person: string;
  incident: IncidentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [assessment, setAssessment] = useState(incident.report_assessment);
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      initialFocus="title"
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
      <DetailList
        items={[
          { key: "person", label: t("admin.person"), value: person },
          {
            key: "date",
            label: t("admin.occurred"),
            value: <DateText value={incident.occurred_at} includeTime />,
          },
          { key: "place", label: t("admin.location"), value: incident.location },
        ]}
      />
      <Select
        label={t("admin.assessment")}
        value={assessment}
        onValueChange={(value) => setAssessment(value as IncidentRead["report_assessment"])}
      >
        {(["undetermined", "not_required", "required"] as const).map((value) => (
          <option key={value} value={value}>
            {t(`admin.assessment.${value}`)}
          </option>
        ))}
      </Select>
      <p className="panel-description">{t("admin.incidentsHint")}</p>
      <Textarea
        required
        maxLength={limits.assessmentReason}
        label={t("admin.reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </CommandForm>
  );
}
