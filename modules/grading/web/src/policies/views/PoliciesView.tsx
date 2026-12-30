import type { PolicyDraftRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  CreateButton,
  DateText,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordPicker,
  RecordRow,
  TextContent,
  today,
  useCollectionSeries,
  usePermissions,
  useQueryValue,
  useRecordOptions,
  useReferenceNames,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Scale } from "lucide-react";
import { useState } from "react";

import { Approval, ApprovedPolicies } from "../components/Approval";
import { PolicyChecks } from "../components/PolicyChecks";
import { PolicyForm } from "../components/PolicyForm";

export function PoliciesView() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const manage = can("grading.manage");
  const [tab, setTab] = useState(manage ? "drafts" : "approved");
  const [approval, setApproval] = useQueryValue("approval");
  const [receipt, setReceipt] = useState("");
  const years = useRecordOptions("school_years");
  const [chosenYear, setYear] = useQueryValue("policyYear");
  const date = today();
  const names = useReferenceNames(["subjects"]);
  const currentYear = years.rows.find(
    (y) => String(y.starts_on) <= date && date < String(y.ends_on),
  );
  const year = chosenYear || String(currentYear?.id ?? years.rows[0]?.id ?? "");
  const list = useCollectionSeries<PolicyDraftRead>(
    "grading",
    "/api/v1/grading/policy-drafts",
    { school_year_id: year },
    !!year && manage && tab === "drafts",
  );
  const [selected, select] = useQueryValue("policy");
  const [previous, setPrevious] = useState<PolicyDraftRead | undefined>();
  const [create, setCreate] = useState(false);
  const policy =
    manage && tab === "drafts" ? list.data?.find((row) => row.id === selected) : undefined;
  // Při přímém odkazu otevři detail dříve než jeho schválení.
  const loadingDetail =
    selected && manage && tab === "drafts" && (year ? list.isPending : years.isFetching);
  return (
    <>
      {policy && (
        <Dialog open showCancel size="wide" title={t("policies")} onClose={() => select("")}>
          <Panel>
            <PanelHeader
              variant="page"
              title={policy.title}
              actions={
                <>
                  {can("grading.policy.approve") && (
                    <Button onClick={() => setApproval(policy.id)}>{t("approvePolicy")}</Button>
                  )}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setPrevious(policy);
                      setCreate(true);
                    }}
                  >
                    {t("newPolicyVersion")}
                  </Button>
                </>
              }
            />
            <DetailList
              layout="rows"
              items={[
                {
                  key: "subject",
                  label: t("subject"),
                  value: policy.subject_id
                    ? (names.subjects?.[policy.subject_id] ?? t("unknownSubject"))
                    : t("allSubjects"),
                },
                { key: "version", label: t("policyVersion"), value: policy.version },
                {
                  key: "source",
                  label: t("policySource"),
                  value: policy.source_document_reference,
                },
              ]}
            />
            <TextContent>{policy.policy_text}</TextContent>
            <PolicyChecks policy={policy} />
          </Panel>
        </Dialog>
      )}
      {approval && can("grading.policy.approve") && !loadingDetail ? (
        <Approval
          id={approval}
          onClose={() => setApproval("")}
          onSaved={(id) => {
            setApproval("", { policy: "" });
            setTab("approved");
            setReceipt(id);
          }}
        />
      ) : create && manage ? (
        <PolicyForm
          previous={previous}
          initialYear={year}
          onClose={() => setCreate(false)}
          onSaved={(id) => {
            setCreate(false);
            setYear(id, { policy: "" });
          }}
        />
      ) : null}
      <Panel>
        <PanelHeader
          variant="page"
          title={t("policies")}
          description={tab === "approved" ? t("approvedHint") : undefined}
          actions={
            manage &&
            tab === "drafts" && (
              <CreateButton
                onClick={() => {
                  setPrevious(undefined);
                  setCreate(true);
                }}
              >
                {t("newPolicy")}
              </CreateButton>
            )
          }
        />
        <div className="grading-filters">
          <PanelToolbar align="end">
            <RecordPicker
              label={t("schoolYear")}
              resource="school_years"
              multiple={false}
              value={[year].filter(Boolean)}
              onChange={(ids) => {
                select("");
                setYear(ids[0] ?? "");
              }}
            />
            {manage && (
              <ChoiceGroup
                variant="filter"
                stretch={false}
                layout="grid"
                label={t("policies")}
                value={tab}
                onChange={(value) => {
                  setTab(value);
                  setReceipt("");
                  select("");
                }}
                options={[
                  { value: "drafts", label: t("policyDrafts") },
                  { value: "approved", label: t("approvedPolicies") },
                ]}
              />
            )}
          </PanelToolbar>
        </div>
        {tab === "approved" ? (
          <ApprovedPolicies key={year} year={year} initial={receipt} />
        ) : !year ? (
          <EmptyState title={t("chooseSchoolYear")} />
        ) : list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data?.length ? (
          <EmptyState
            icon={<Scale size={32} />}
            title={t("noPolicies")}
            description={t("policyDraftHint")}
          />
        ) : (
          <>
            {" "}
            <p className="grading-caption">{t("policyDraftHint")}</p>
            <ul className="ui-plain-list">
              {list.data.map((row) => (
                <RecordRow
                  key={row.id}
                  title={row.title}
                  open={{ label: t("open"), onClick: () => select(row.id) }}
                >
                  <ValueGroup>
                    <ValueText kind="subject">
                      {row.subject_id
                        ? (names.subjects?.[row.subject_id] ?? t("unknownSubject"))
                        : t("allSubjects")}
                    </ValueText>
                    <ValueText>{t("policyVersionValue", { version: row.version })}</ValueText>
                    <DateText value={row.effective_from} />
                  </ValueGroup>
                  <p>{row.source_document_reference}</p>
                </RecordRow>
              ))}
            </ul>
          </>
        )}
        {tab === "drafts" && <LoadMore {...list.continuation} />}
      </Panel>
    </>
  );
}
