import type {
  ConfirmProfile,
  InstitutionChoice,
  ProfileConfirmationRead,
  ReportProfileRead,
} from "@bod/api-client";

import {
  ChoiceGroup,
  CommandForm,
  DateText,
  DisclosureSummary,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  TextContent,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reporting, useReportingActions } from "../api";
import { useReportAccess } from "../hooks/useReportAccess";
import { ExpertAssignments } from "./ExpertAssignments";

type Props = { institution: InstitutionChoice; profile: ReportProfileRead };
type Role = ConfirmProfile["role"];

export function ProfileApproval({ institution, profile }: Props) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const can = usePermissions();
  const manager = can("registry.manage");
  const expert = can("registry.profile.approve");
  const assignments = useQuery({ ...reporting.schools(true), enabled: expert });
  const assigned =
    expert && assignments.isSuccess && assignments.data.some((row) => row.id === institution.id);
  const showHistory = access?.history || assigned;
  const list = useQuery({
    ...reporting.confirmations(profile.id, institution.id),
    enabled: showHistory,
  });
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("report.approval")} description={t("report.approvalHint")} />
      {showHistory && list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : showHistory && list.isPending ? (
        <LoadingState />
      ) : (
        <ApprovalOverview
          key={profile.revision}
          institution={institution}
          profile={profile}
          rows={showHistory ? list.data : undefined}
          approve={!!access?.approve}
          assigned={assigned}
        />
      )}
      {expert &&
        (assignments.isError ? (
          <ErrorState error={assignments.error} onRetry={assignments.refetch} />
        ) : assignments.isPending ? (
          <LoadingState />
        ) : (
          !assigned && <p className="panel-description">{t("report.notAssigned")}</p>
        ))}
      {manager && can("users.manage") && <ExpertAssignments institution={institution} />}
    </Panel>
  );
}

function ApprovalOverview({
  institution,
  profile,
  rows,
  approve,
  assigned,
}: Props & {
  rows?: ProfileConfirmationRead[];
  approve: boolean;
  assigned: boolean;
}) {
  const { t } = useTranslation("school");
  const [editing, edit] = useState<Role>();
  const current = new Map<Role, ProfileConfirmationRead>();
  for (const row of rows ?? []) {
    if (row.profile_revision !== profile.revision) continue;
    const previous = current.get(row.role);
    if (
      !previous ||
      row.confirmed_at > previous.confirmed_at ||
      (row.confirmed_at === previous.confirmed_at && row.id > previous.id)
    )
      current.set(row.role, row);
  }
  const history = (rows ?? []).filter((row) => current.get(row.role) !== row);
  const title = (role: Role) => t(role === "school" ? "report.school" : "report.expert");
  const allowed = (role: Role) => (role === "school" ? approve : assigned);
  return (
    <>
      <ul className="ui-plain-list">
        {(["school", "expert"] as const).map((role) => {
          if (!rows && !allowed(role)) return null;
          const row = current.get(role);
          return (
            <RecordRow
              key={role}
              title={title(role)}
              metadata={
                rows && (
                  <ValueText emphasis tone={row ? "success" : "warning"}>
                    {t(row ? "report.recorded" : "report.missing")}
                  </ValueText>
                )
              }
              actions={
                allowed(role) && (
                  <NavigationButton size="default" onClick={() => edit(role)}>
                    {t(role === "school" ? "report.recordSchool" : "report.recordExpert")}
                  </NavigationButton>
                )
              }
            >
              {row && <ConfirmationDetails row={row} />}
              {row?.primary_file_only_applicable === false &&
                !profile.additional_files_supported && (
                  <p role="status">{t("report.supplementaryUnsupported")}</p>
                )}
            </RecordRow>
          );
        })}
      </ul>
      {!!history.length && (
        <details>
          <DisclosureSummary>
            {t("report.approvalHistory", { count: history.length })}
          </DisclosureSummary>
          <ul className="ui-plain-list">
            {history.map((row) => (
              <RecordRow
                key={row.id}
                title={title(row.role)}
                metadata={
                  <ValueText>
                    {t(
                      row.profile_revision === profile.revision ? "report.replaced" : "report.old",
                    )}
                  </ValueText>
                }
              >
                <ConfirmationDetails row={row} />
              </RecordRow>
            ))}
          </ul>
        </details>
      )}
      {editing && allowed(editing) && (
        <ConfirmationForm
          role={editing}
          institution={institution}
          profile={profile}
          close={() => edit(undefined)}
        />
      )}
    </>
  );
}

function ConfirmationDetails({ row }: { row: ProfileConfirmationRead }) {
  const { t } = useTranslation("school");
  return (
    <>
      <DateText value={row.confirmed_at} includeTime />
      <TextContent>{row.evidence_reference}</TextContent>
      {row.role === "school" && (
        <p>{t(row.primary_file_only_applicable ? "report.scopeYes" : "report.scopeNo")}</p>
      )}
    </>
  );
}

function ConfirmationForm({
  institution,
  profile,
  role,
  close,
}: Props & { role: Role; close: () => void }) {
  const { t } = useTranslation("school");
  const actions = useReportingActions();
  const [scope, setScope] = useState("");
  const [reference, setReference] = useState("");
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t(role === "school" ? "report.recordSchool" : "report.recordExpert")}
      values={{ scope, reference }}
      onClose={close}
      disabled={!reference.trim() || (role === "school" && !scope)}
      onSubmit={() =>
        actions.confirm(profile.id, {
          role,
          institution_id: institution.id,
          expected_profile_revision: profile.revision,
          primary_file_only_applicable: role === "school" ? scope === "yes" : null,
          evidence_reference: reference.trim(),
        })
      }
    >
      <TextContent>
        {t("report.institution", { name: institution.name, izo: institution.izo })}
      </TextContent>
      <p>{profile.version}</p>
      {role === "school" && (
        <ChoiceGroup
          label={t("report.applicable")}
          showLabel
          required
          layout="list"
          value={scope}
          onChange={setScope}
          options={[
            { value: "yes", label: t("report.scopeYes") },
            { value: "no", label: t("report.scopeNo") },
          ]}
        />
      )}
      {scope === "no" && !profile.additional_files_supported && (
        <p role="status">{t("report.supplementaryUnsupported")}</p>
      )}
      <Input
        required
        label={t("report.reference")}
        value={reference}
        maxLength={1000}
        onChange={(e) => setReference(e.target.value)}
      />
    </CommandForm>
  );
}
