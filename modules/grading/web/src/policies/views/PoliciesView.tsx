import type { PolicyDraftRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  Button,
  ChoiceGroup,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordPicker,
  RecordRow,
  TextContent,
  today,
  usePagedCollection,
  usePermissions,
  useQueryValue,
  useRecordOptions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { Approval, ApprovedPolicies } from "../components/Approval";
import { PolicyChecks } from "../components/PolicyChecks";
import { PolicyForm } from "../components/PolicyForm";
export function PoliciesView({ navigation }: { navigation: ReactNode }) {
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
  const list = usePagedCollection<PolicyDraftRead>(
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
  return (
    <ModuleLayout title={t("pageTitle")} navigation={navigation}>
      {approval && can("grading.policy.approve") ? (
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
            list.setOffset(0);
          }}
        />
      ) : policy ? (
        <Panel>
          <PanelHeader
            title={policy.title}
            actions={
              <>
                <NavigationButton size="default" onClick={() => select("")}>
                  {t("back")}
                </NavigationButton>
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
            layout="columns"
            items={[
              {
                key: "subject",
                label: t("subject"),
                value: policy.subject_id
                  ? (names.subjects?.[policy.subject_id] ?? t("unknownSubject"))
                  : t("allSubjects"),
              },
              { key: "version", label: t("policyVersion"), value: policy.version },
              { key: "source", label: t("policySource"), value: policy.source_document_reference },
            ]}
          />
          <TextContent>{policy.policy_text}</TextContent>
          <PolicyChecks policy={policy} />
        </Panel>
      ) : (
        <Panel>
          <PanelHeader
            title={t("policies")}
            description={t(tab === "drafts" ? "policyDraftHint" : "approvedHint")}
            actions={
              manage &&
              tab === "drafts" && (
                <Button
                  onClick={() => {
                    setPrevious(undefined);
                    setCreate(true);
                  }}
                >
                  {t("newPolicy")}
                </Button>
              )
            }
          />
          {manage && (
            <ChoiceGroup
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
          <RecordPicker
            label={t("schoolYear")}
            resource="school_years"
            multiple={false}
            value={[year].filter(Boolean)}
            onChange={(ids) => {
              select("");
              setYear(ids[0] ?? "");
              list.setOffset(0);
            }}
          />
          {tab === "approved" ? (
            <ApprovedPolicies key={year} year={year} initial={receipt} />
          ) : !year ? (
            <EmptyState title={t("chooseSchoolYear")} />
          ) : list.isPending ? (
            <LoadingState />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={list.refetch} />
          ) : !list.data?.length ? (
            <EmptyState title={t("noPolicies")} />
          ) : (
            <ul className="ui-plain-list">
              {list.data.map((row) => (
                <RecordRow
                  key={row.id}
                  title={row.title}
                  actions={
                    <NavigationButton size="default" onClick={() => select(row.id)}>
                      {t("open")}
                    </NavigationButton>
                  }
                >
                  <p>
                    {row.subject_id
                      ? (names.subjects?.[row.subject_id] ?? t("unknownSubject"))
                      : t("allSubjects")}
                  </p>
                  <p>{t("policyVersionValue", { version: row.version })}</p>
                  <DateText value={row.effective_from} />
                  <p>{row.source_document_reference}</p>
                </RecordRow>
              ))}
            </ul>
          )}
          {tab === "drafts" && (
            <Pagination
              offset={list.offset}
              count={list.data?.length ?? 0}
              pending={list.isFetching}
              onChange={list.setOffset}
            />
          )}
        </Panel>
      )}
    </ModuleLayout>
  );
}
