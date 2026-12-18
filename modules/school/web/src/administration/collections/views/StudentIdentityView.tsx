import type {
  InstitutionChoice,
  RegistryStudentRead,
  ReportingRecordRead,
  ReportProfileRead,
} from "@bod/api-client";

import {
  Button,
  CommandForm,
  DatePicker,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reportIssueKey } from "../../../i18n/report-issues";
import { RevealValue } from "../../../identity/components/RevealValue";
import { administrationQueries } from "../../api";
import { InstitutionForm, OrganizationForm } from "../../organizations/views/OrganizationProfile";
import { previewFields, reporting, useReportingActions } from "../api";
import { PersonalIdField, validPersonalId } from "../components/PersonalIdField";

type Props = { student: RegistryStudentRead; close: () => void };

export function StudentIdentityView({ student, close }: Props) {
  const { t } = useTranslation("school");
  const schools = useQuery(reporting.schools());
  const profiles = useQuery(reporting.profiles());
  const [schoolId, choose] = useState("");
  const school =
    schools.data?.find((row) => row.id === schoolId) ??
    (schools.data?.length === 1 ? schools.data[0] : undefined);
  const profile = profiles.data?.find(
    (row) =>
      row.id === "cz_ss_026" &&
      row.fields.some((field) => field.name === "RODC" && !field.generated),
  );
  const name = [student.first_name, student.last_name].join(" ");
  if (school && profile)
    return (
      <StudentRecords
        key={school.id}
        school={school}
        student={student}
        profile={profile}
        close={close}
        change={schools.data && schools.data.length > 1 ? () => choose("") : undefined}
      />
    );
  if (schools.isSuccess && !schools.data.length) return <SetupSchool close={close} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={name}
        description={t("identity.number")}
        actions={
          <NavigationButton size="default" onClick={close}>
            {t("identity.back")}
          </NavigationButton>
        }
      />
      {schools.isError || profiles.isError ? (
        <ErrorState
          error={schools.error ?? profiles.error}
          onRetry={() => {
            void schools.refetch();
            void profiles.refetch();
          }}
        />
      ) : schools.isPending || profiles.isPending ? (
        <LoadingState />
      ) : !profile ? (
        <EmptyState title={t("report.noProfiles")} />
      ) : (
        <Select label={t("admin.institution")} searchable value={schoolId} onValueChange={choose}>
          <option value="">{t("identity.chooseSchool")}</option>
          {schools.data.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name} {row.izo}
            </option>
          ))}
        </Select>
      )}
    </Panel>
  );
}

function SetupSchool({ close }: Pick<Props, "close">) {
  const { t } = useTranslation("school");
  const organizations = useQuery(administrationQueries.organizations());
  const [org, setOrg] = useState("");
  const [creating, create] = useState(false);
  const chosen = org || (organizations.data?.length === 1 ? organizations.data[0]?.id : "");
  if (creating)
    return chosen ? (
      <InstitutionForm organization={chosen} onClose={() => create(false)} />
    ) : (
      <OrganizationForm onClose={() => create(false)} />
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("identity.setup")}
        description={t("identity.setupHint")}
        actions={
          <NavigationButton size="default" onClick={close}>
            {t("identity.back")}
          </NavigationButton>
        }
      />
      {organizations.isError ? (
        <ErrorState error={organizations.error} onRetry={organizations.refetch} />
      ) : organizations.isPending ? (
        <LoadingState />
      ) : (
        <>
          {organizations.data.length > 1 && (
            <Select label={t("admin.organization")} value={org} onValueChange={setOrg}>
              <option value="">{t("admin.organization")}</option>
              {organizations.data.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
          )}
          <div className="page-actions">
            <Button disabled={!!organizations.data.length && !chosen} onClick={() => create(true)}>
              {t(organizations.data.length ? "admin.addInstitution" : "admin.addOrganization")}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}

type Scope = Props & { school: InstitutionChoice; profile: ReportProfileRead };
function StudentRecords({ change, ...props }: Scope & { change?: () => void }) {
  const { student, school, profile, close } = props;
  const { t } = useTranslation("school");
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState<ReportingRecordRead>();
  const list = useQuery({
    ...reporting.records(profile.id, school.id, offset, student.id),
    refetchOnWindowFocus: false,
  });
  const records = list.data ?? [];
  const only = records.length === 1 && offset === 0 ? records[0] : undefined;
  const previous = selected ?? only;
  if (list.isSuccess && (previous || (!records.length && !offset))) {
    if (
      previous &&
      (!previous.attributes ||
        previous.student_id !== student.id ||
        previous.institution_id !== school.id ||
        previous.profile_id !== profile.id)
    )
      return (
        <Panel>
          <EmptyState
            title={t("identity.unavailable")}
            action={
              <NavigationButton size="default" onClick={close}>
                {t("identity.back")}
              </NavigationButton>
            }
          />
        </Panel>
      );
    return (
      <IdentityForm
        key={previous?.id ?? "new"}
        {...props}
        previous={previous}
        close={selected ? () => select(undefined) : (change ?? close)}
        saved={close}
      />
    );
  }
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("identity.chooseRecord")}
        description={school.name}
        actions={
          <NavigationButton size="default" onClick={close}>
            {t("identity.back")}
          </NavigationButton>
        }
      />
      {list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.isPending ? (
        <LoadingState />
      ) : (
        <>
          <ul className="ui-plain-list">
            {records.map((row) => (
              <RecordRow
                key={row.id}
                title={row.student_name}
                actions={
                  <NavigationButton size="default" onClick={() => select(row)}>
                    {t("registry.open")}
                  </NavigationButton>
                }
              >
                {t("report.summary", { part: row.school_part, version: row.version })}{" "}
                <DateText value={row.effective_from} />
              </RecordRow>
            ))}
          </ul>
          <Pagination offset={offset} count={records.length} pageSize={50} onChange={setOffset} />
        </>
      )}
    </Panel>
  );
}

function IdentityForm({
  profile,
  school,
  student,
  previous,
  close,
  saved,
}: Scope & { previous?: ReportingRecordRead; saved: () => void }) {
  const { t } = useTranslation("school");
  const actions = useReportingActions();
  const can = usePermissions();
  const original = previous?.attributes?.RODC ?? "";
  const [value, setValue] = useState(original);
  const [reference, setReference] = useState(previous?.source_reference ?? "");
  const [reason, setReason] = useState("");
  const [part, setPart] = useState(previous?.school_part ?? "");
  const [from, setFrom] = useState(previous?.effective_from ?? profile.window_start);
  const body = {
    student_id: student.id,
    institution_id: school.id,
    school_part: part,
    effective_from: from,
    effective_to: previous?.effective_to ?? null,
    attributes: { ...previous?.attributes, RODC: value },
  };
  const valid =
    validPersonalId(value) &&
    value !== original &&
    /^\d{2}$/.test(part) &&
    !!from &&
    !!reference.trim() &&
    (!previous || !!reason.trim());
  return (
    <CommandForm
      recoverable
      title={t("identity.title", { name: [student.first_name, student.last_name].join(" ") })}
      values={{ body, reason, reference }}
      disabled={!valid}
      onClose={close}
      onSaved={saved}
      submitLabel={t(previous ? "identity.correct" : "identity.create")}
      onSubmit={async () => {
        const guidance = await previewFields(profile.id, body);
        const issue = guidance.flatMap((field) =>
          field.name === "RODC"
            ? field.issues
            : field.issues.filter((code) => code === "registry_birth_period_mismatch"),
        )[0];
        if (issue) throw new Error(t(reportIssueKey(issue)));
        return actions.record(profile.id, {
          ...body,
          source_reference: reference.trim(),
          ...(previous
            ? {
                previous_id: previous.id,
                expected_previous_revision: previous.revision,
                correction_reason: reason.trim(),
              }
            : {}),
        });
      }}
    >
      <p>
        <strong>{school.name}</strong>{" "}
        {previous && (
          <>
            {t("report.summary", { part: previous.school_part, version: previous.version })}{" "}
            <DateText value={previous.effective_from} />
          </>
        )}
      </p>
      <p>{t(previous ? "identity.versionHint" : "identity.newHint")}</p>
      {previous && can("school.identity.verify") && can("school.identity.reveal") && (
        <RevealValue field="national_id" student={student.id} report={previous.id} />
      )}
      <PersonalIdField value={value} onChange={setValue} />
      {!previous && (
        <div className="ui-form-grid">
          <Input
            label={t("report.part")}
            value={part}
            inputMode="numeric"
            required
            maxLength={2}
            onChange={(e) => setPart(e.target.value)}
          />
          <DatePicker label={t("report.from")} required value={from} onChange={setFrom} />
        </div>
      )}
      <Input
        label={t("report.source")}
        required
        value={reference}
        maxLength={1000}
        onChange={(e) => setReference(e.target.value)}
      />
      {previous && (
        <Input
          label={t("report.reason")}
          description={t("identity.reasonHint")}
          required
          value={reason}
          maxLength={1000}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
    </CommandForm>
  );
}
