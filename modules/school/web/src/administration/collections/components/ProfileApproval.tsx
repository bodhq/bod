import type {
  ConfirmProfile,
  InstitutionChoice,
  ProfileConfirmationRead,
  ReportProfileRead,
  SupplementaryFiles,
  SupplementExport,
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
  Stack,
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

const fileKeys = ["ssa_026", "po_026"] as const;
const fileVersions = { ssa_026: "SSa.026", po_026: "PO.026" } satisfies Record<
  keyof SupplementaryFiles,
  SupplementExport["version"]
>;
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
    <Panel stack>
      <PanelHeader title={t("report.approval")} description={t("report.approvalHint")} />
      {profile.supplementary_layouts?.map((layout) => {
        if (typeof layout.version !== "string" || !Array.isArray(layout.fields)) return null;
        const names = layout.fields.flatMap((field) =>
          field?.generated === false && typeof field.name === "string" ? [field.name] : [],
        );
        if (!names.length) return null;
        return (
          <details key={layout.version}>
            <DisclosureSummary>
              {t("report.editableFields", { version: layout.version })}
            </DisclosureSummary>
            <TextContent>{names.join(", ")}</TextContent>
          </details>
        );
      })}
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
      {row.supplementary_files &&
        fileKeys.map((key) => {
          const item = row.supplementary_files?.[key];
          return (
            item && (
              <TextContent key={key}>
                {t("report.decision", {
                  version: fileVersions[key],
                  decision: t(item.required ? "report.need" : "report.skip"),
                  reason: item.reason,
                })}
              </TextContent>
            )
          );
        })}
      {row.role === "school" && !row.supplementary_files && (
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
  const [decisions, setDecisions] = useState({
    ssa_026: { value: "", reason: "" },
    po_026: { value: "", reason: "" },
  });
  const separate = role === "school" && profile.additional_files_supported;
  const decision = (key: keyof SupplementaryFiles) => ({
    required: decisions[key].value === "yes",
    reason: decisions[key].reason.trim(),
  });
  const files = separate ? { ssa_026: decision("ssa_026"), po_026: decision("po_026") } : undefined;
  const [scope, setScope] = useState("");
  const [reference, setReference] = useState("");
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t(role === "school" ? "report.recordSchool" : "report.recordExpert")}
      values={{ scope, reference, decisions }}
      onClose={close}
      disabled={
        !reference.trim() ||
        (separate
          ? Object.values(decisions).some((item) => !item.value || !item.reason.trim())
          : role === "school" && !scope)
      }
      onSubmit={() =>
        actions.confirm(profile.id, {
          role,
          institution_id: institution.id,
          expected_profile_revision: profile.revision,
          supplementary_files: files,
          primary_file_only_applicable: files
            ? !(files.ssa_026.required || files.po_026.required)
            : role === "school"
              ? scope === "yes"
              : null,
          evidence_reference: reference.trim(),
        })
      }
    >
      <TextContent>
        {t("report.institution", { name: institution.name, izo: institution.izo })}
      </TextContent>
      <p>{profile.version}</p>
      {separate &&
        fileKeys.map((key) => {
          const item = decisions[key];
          const version = fileVersions[key];
          const update = (patch: Partial<typeof item>) =>
            setDecisions((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
          return (
            <Stack key={key}>
              <ChoiceGroup
                label={version}
                required
                showLabel
                value={item.value}
                onChange={(value) => update({ value })}
                options={[
                  { value: "yes", label: t("report.need") },
                  { value: "no", label: t("report.skip") },
                ]}
              />
              <Input
                required
                label={t("report.reasonFor", { version })}
                value={item.reason}
                maxLength={500}
                onChange={(e) => update({ reason: e.target.value })}
              />
            </Stack>
          );
        })}
      {role === "school" && !separate && (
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
