import type {
  CollectionRead,
  ImportedCodeList,
  InstitutionChoice,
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
import { ProfileApproval } from "../components/ProfileApproval";
import { ReportingRecords } from "../components/ReportingRecords";
import { useReportAccess } from "../hooks/useReportAccess";

type Props = {
  institution: InstitutionChoice;
  open: (row: CollectionRead) => void;
  onClose: () => void;
};

// pro profily vykazu, pred upravou zohledni prava zapisu.
export function ReportProfiles({
  institution,
  management,
}: {
  institution: InstitutionChoice;
  management?: Omit<Props, "institution">;
}) {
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
            management && (
              <NavigationButton size="default" onClick={management.onClose}>
                {t("admin.back")}
              </NavigationButton>
            )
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
      {profiles.isSuccess &&
        current &&
        (management ? (
          <Preparation
            key={current.id}
            institution={institution}
            {...management}
            profile={current}
          />
        ) : (
          <ProfileApproval key={current.id} profile={current} institution={institution} />
        ))}
    </div>
  );
}

function Preparation({ institution, profile, open }: Props & { profile: ReportProfileRead }) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const can = usePermissions();
  const approval =
    access?.history ||
    access?.approve ||
    can("registry.profile.approve") ||
    (can("registry.manage") && can("users.manage"));
  const [tab, setTab] = useState<"approval" | "records" | "export">(
    approval ? "approval" : "records",
  );
  const [bundle, store] = useState<{ revision: string; lists: ImportedCodeList[] }>();
  const actions = useReportingActions();
  const versions = bundle && bundle.revision === profile.code_bundle_revision ? bundle.lists : [];
  return (
    <>
      {(approval || access?.write) && (
        <ChoiceGroup
          variant="filter"
          label={t("report.profiles")}
          value={tab}
          onChange={setTab}
          options={[
            ...(approval ? [{ value: "approval" as const, label: t("report.approval") }] : []),
            { value: "records", label: t("report.records") },
            ...(access?.write ? [{ value: "export" as const, label: t("report.prepare") }] : []),
          ]}
        />
      )}
      {tab === "records" ? (
        <ReportingRecords profile={profile} institution={institution.id} />
      ) : tab === "approval" ? (
        <ProfileApproval profile={profile} institution={institution} />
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
          {!!versions.length && (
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
}: Props & {
  profile: ReportProfileRead;
  ids: string[];
}) {
  const { t } = useTranslation("school");
  const actions = useSchoolAdministrationActions();
  const [part, setPart] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const profileId = profile.id;
  if (profileId !== "cz_ss_026") return <EmptyState title={t("report.noProfiles")} />;
  return (
    <CommandForm
      recoverable
      title={t("report.prepare")}
      values={{ part, name, email, phone }}
      onClose={onClose}
      disabled={!/^\d{2}$/.test(part) || !name.trim() || !email.trim() || !phone.trim()}
      onSubmit={() =>
        actions.createCollection({
          institution_id: institution.id,
          collection_code: "M8",
          profile_id: profileId,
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
