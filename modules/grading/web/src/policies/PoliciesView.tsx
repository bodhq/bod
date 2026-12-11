import type { PolicyDraftRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  Button,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  Pagination,
  Panel,
  PanelHeader,
  RecordPicker,
  RecordRow,
  TextContent,
  usePagedCollection,
  useQueryValue,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { PolicyChecks } from "./PolicyChecks";
import { PolicyForm } from "./PolicyForm";
export function PoliciesView({ navigation }: { navigation: ReactNode }) {
  const { t } = useTranslation("grading");
  const years = useRecordOptions("school_years");
  const [chosenYear, setYear] = useQueryValue("policyYear");
  const year = chosenYear || String(years.rows[0]?.id ?? "");
  const list = usePagedCollection<PolicyDraftRead>(
    "grading",
    "/api/v1/grading/policy-drafts",
    { school_year_id: year },
    !!year,
  );
  const [selected, select] = useQueryValue("policy");
  const [previous, setPrevious] = useState<PolicyDraftRead | undefined>();
  const [create, setCreate] = useState(false);
  const policy = list.data?.find((row) => row.id === selected);
  return (
    <ModuleLayout title={t("pageTitle")} navigation={navigation}>
      {create ? (
        <PolicyForm previous={previous} onClose={() => setCreate(false)} />
      ) : policy ? (
        <Panel>
          <PanelHeader
            title={policy.title}
            actions={
              <>
                <Button variant="secondary" onClick={() => select("")}>
                  {t("back")}
                </Button>
                <Button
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
            items={[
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
            description={t("policyDraftHint")}
            actions={
              <Button
                onClick={() => {
                  setPrevious(undefined);
                  setCreate(true);
                }}
              >
                {t("newPolicy")}
              </Button>
            }
          />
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
          {!year ? (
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
                    <Button variant="secondary" onClick={() => select(row.id)}>
                      {t("open")}
                    </Button>
                  }
                >
                  <p>{t("policyVersionValue", { version: row.version })}</p>
                  <DateText value={row.effective_from} />
                  <p>{row.source_document_reference}</p>
                </RecordRow>
              ))}
            </ul>
          )}
          <Pagination
            offset={list.offset}
            count={list.data?.length ?? 0}
            pending={list.isFetching}
            onChange={list.setOffset}
          />
        </Panel>
      )}
    </ModuleLayout>
  );
}
