import type {
  CollectionRead,
  ConfirmProfile,
  ImportedCodeList,
  ReportProfileRead,
} from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  Select,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useSchoolAdministrationActions } from "../../api";
import { reporting, useReportingActions } from "../api";
import { ReportingRecords } from "../components/ReportingRecords";

type Props = { institution: string; open: (row: CollectionRead) => void; onClose: () => void };

export function ReportProfiles(props: Props) {
  const { t } = useTranslation("school");
  const profiles = useQuery(reporting.profiles());
  const [id, choose] = useState("");
  const current = profiles.data?.find((row) => row.id === id) ?? profiles.data?.[0];
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("report.profiles")}
          description={t("report.scope")}
          actions={
            <NavigationButton size="default" onClick={props.onClose}>
              {t("admin.back")}
            </NavigationButton>
          }
        />
        {profiles.isError ? (
          <ErrorState error={profiles.error} onRetry={profiles.refetch} />
        ) : profiles.isPending ? (
          <LoadingState />
        ) : !current ? (
          <EmptyState title={t("report.noProfiles")} />
        ) : (
          <>
            {profiles.data.length > 1 && (
              <Select label={t("report.profiles")} value={current.id} onValueChange={choose}>
                {profiles.data.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.version}
                  </option>
                ))}
              </Select>
            )}
            <div className="page-actions">
              <strong>{current.version}</strong>
              <DateText value={current.reference_date} />
              <a
                className="ui-link"
                href={current.methodology_url}
                target="_blank"
                rel="noreferrer"
              >
                {t("report.method")}
              </a>
              <a className="ui-link" href={current.structure_url} target="_blank" rel="noreferrer">
                {t("report.structure")}
              </a>
            </div>
          </>
        )}
      </Panel>
      {current && <Preparation key={current.id} {...props} profile={current} />}
    </div>
  );
}

function Preparation({ institution, profile, open }: Props & { profile: ReportProfileRead }) {
  const { t } = useTranslation("school");
  const [tab, setTab] = useState<"approval" | "records" | "export">("approval");
  const [bundle, store] = useState<{ revision: string; lists: ImportedCodeList[] }>();
  const actions = useReportingActions();
  const versions = bundle?.revision === profile.code_bundle_revision ? bundle.lists : [];
  return (
    <>
      <ChoiceGroup
        variant="filter"
        label={t("report.profiles")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "approval", label: t("report.approval") },
          { value: "records", label: t("report.records") },
          { value: "export", label: t("report.prepare") },
        ]}
      />
      {tab === "records" ? (
        <ReportingRecords profile={profile} institution={institution} />
      ) : tab === "approval" ? (
        <Approval profile={profile} institution={institution} />
      ) : (
        <>
          <Panel className="ui-stack">
            <PanelHeader
              title={t("report.codes")}
              description={t("report.codeHint")}
              actions={
                <Button
                  isLoading={actions.isPending}
                  onClick={() => {
                    void actions
                      .importCodes(profile.id, {
                        expected_bundle_revision: profile.code_bundle_revision,
                      })
                      .then((lists) => store({ lists, revision: profile.code_bundle_revision }))
                      .catch(() => {});
                  }}
                >
                  {t("report.import")}
                </Button>
              }
            />
            {actions.isError && <ErrorState error={actions.error} />}
            {!!versions.length && (
              <p role="status">{t("report.loaded", { count: versions.length })}</p>
            )}
          </Panel>
          {!!versions.length && profile.id === "cz_ss_026" && (
            <CollectionStart
              institution={institution}
              profile={profile}
              open={open}
              ids={versions.map((v) => v.id)}
              onClose={() => setTab("records")}
            />
          )}
        </>
      )}
    </>
  );
}

function CollectionStart({
  institution,
  profile,
  ids,
  open,
  onClose,
}: Props & { profile: ReportProfileRead; ids: string[] }) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [part, setPart] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <CommandForm
      recoverable
      title={t("report.prepare")}
      values={{ part, name, email, phone }}
      onClose={onClose}
      disabled={!/^\d{2}$/.test(part) || !name.trim() || !email.trim() || !phone.trim()}
      onSubmit={() =>
        actions.createCollection({
          institution_id: institution,
          collection_code: "M8",
          profile_id: "cz_ss_026",
          reference_date: profile.reference_date,
          school_part: part,
          contact_name: name.trim(),
          contact_email: email.trim(),
          contact_phone: phone.trim(),
          code_list_version_ids: ids,
        })
      }
      onSaved={(result) => open(result as CollectionRead)}
    >
      <Input
        required
        label={t("report.part")}
        inputMode="numeric"
        value={part}
        maxLength={2}
        onChange={(e) => setPart(e.target.value)}
      />
      <Input
        required
        label={t("report.contact")}
        value={name}
        maxLength={250}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        required
        type="email"
        label={t("report.email")}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        required
        type="tel"
        label={t("report.phone")}
        value={phone}
        maxLength={100}
        onChange={(e) => setPhone(e.target.value)}
      />
    </CommandForm>
  );
}

function Approval({ institution, profile }: { institution: string; profile: ReportProfileRead }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const actions = useReportingActions();
  const list = useQuery(reporting.confirmations(profile.id, institution));
  const [role, setRole] = useState<ConfirmProfile["role"]>("school");
  const [scope, setScope] = useState("");
  const [reference, setReference] = useState("");
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("report.approval")} description={t("report.approvalHint")} />
      {list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : (
        list.data.map((row) => (
          <div key={row.id}>
            <strong>{t(row.role === "school" ? "report.school" : "report.expert")}</strong>{" "}
            <DateText value={row.confirmed_at} includeTime />
            <p>{row.evidence_reference}</p>
            {row.profile_revision !== profile.revision && <small>{t("report.old")}</small>}
            {row.role === "school" && (
              <p>{t(row.primary_file_only_applicable ? "report.scopeYes" : "report.scopeNo")}</p>
            )}
          </div>
        ))
      )}
      {can("registry.profile.approve") && (
        <ChoiceGroup<ConfirmProfile["role"]>
          label={t("report.approval")}
          value={role}
          onChange={(v) => {
            setRole(v);
            setScope("");
            setReference("");
            actions.reset();
          }}
          disabled={actions.isPending}
          options={[
            { value: "school", label: t("report.school") },
            { value: "expert", label: t("report.expert") },
          ]}
        />
      )}
      {role === "school" && (
        <ChoiceGroup
          label={t("report.applicable")}
          showLabel
          layout="list"
          disabled={actions.isPending}
          value={scope}
          onChange={setScope}
          options={[
            { value: "yes", label: t("report.scopeYes") },
            { value: "no", label: t("report.scopeNo") },
          ]}
        />
      )}
      <Input
        required
        label={t("report.reference")}
        disabled={actions.isPending}
        value={reference}
        maxLength={1000}
        onChange={(e) => setReference(e.target.value)}
      />
      {actions.isError && <ErrorState error={actions.error} />}
      <div className="page-actions">
        <Button
          isLoading={actions.isPending}
          disabled={
            !reference.trim() ||
            (role === "school" && !scope) ||
            !can(role === "school" ? "registry.manage" : "registry.profile.approve")
          }
          onClick={() =>
            void actions
              .confirm(profile.id, {
                role,
                institution_id: institution,
                expected_profile_revision: profile.revision,
                primary_file_only_applicable: role === "school" ? scope === "yes" : null,
                evidence_reference: reference.trim(),
              })
              .then(() => {
                setReference("");
                setScope("");
              })
              .catch(() => {})
          }
        >
          {t("report.confirm")}
        </Button>
      </div>
    </Panel>
  );
}
