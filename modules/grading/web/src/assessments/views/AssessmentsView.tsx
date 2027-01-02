import type { AssessmentRead } from "@bod/api-client";

import {
  Badge,
  ChoiceGroup,
  ClearFiltersButton,
  CreateButton,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  textMatcher,
  today,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useGradebook } from "../../gradebook/hooks/useGradebook";
import { useTeachingContext } from "../../teaching/hooks/useTeachingContext";
import { useAssessment, useAssessments } from "../api";
import { AssessmentDetail } from "../components/AssessmentDetail";
import { AssessmentForm, useAssessmentKind } from "../components/AssessmentForm";
import { GradeWeightValue } from "../components/GradeWeight";

export function AssessmentsView() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const kind = useAssessmentKind();
  const list = useAssessments();
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, select] = useQueryValue("assessment");
  const [created, setCreated] = useState<AssessmentRead | null>(null);
  const known =
    list.data?.find((row) => row.id === selected) ?? (created?.id === selected ? created : null);
  const staff = can("grading.write") || can("grading.manage");
  const { query } = useGradebook(!staff);
  const names = useTeachingContext(today(), query.data);
  const matches = textMatcher(search);
  const rows = list.data?.filter(
    (row) =>
      (!staff || status === "all" || row.status === status) &&
      matches(
        [row.title, names.groups[row.group_id], names.subjects[row.subject_id], kind(row.kind)]
          .filter(Boolean)
          .join(" "),
      ),
  );
  const create = staff && (
    <CreateButton onClick={() => select("new")}>{t("newAssessment")}</CreateButton>
  );
  return (
    <>
      {selected === "new" && staff ? (
        <AssessmentForm
          onClose={() => select("")}
          onSaved={(assessment) => {
            setCreated(assessment);

            select(assessment.id);
          }}
        />
      ) : selected ? (
        <AssessmentOptions id={selected} known={known} onClose={() => select("")} />
      ) : null}
      <Panel>
        <PanelHeader
          variant="page"
          title={t("assessments")}
          description={staff ? t("assessmentHint") : t("resultsHint")}
        />
        {!!list.data?.length && (
          <div className="grading-filters">
            <PanelToolbar align="end" actions={create}>
              <Input
                label={t("searchAssessments")}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {staff && (
                <ChoiceGroup
                  variant="filter"
                  layout="grid"
                  label={t("status")}
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: "all", label: t("allGrades") },
                    { value: "draft", label: t("draft") },
                    { value: "published", label: t("published") },
                  ]}
                />
              )}
            </PanelToolbar>
          </div>
        )}
        {list.isPending ? (
          <LoadingState layout="list" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data?.length ? (
          <EmptyState title={t("noAssessments")} action={create} />
        ) : !rows?.length ? (
          <EmptyState
            title={t("noAssessmentMatch")}
            action={
              <ClearFiltersButton
                onClick={() => {
                  setSearch("");
                  setStatus("all");
                }}
              >
                {t("clearAssessmentSearch")}
              </ClearFiltersButton>
            }
          />
        ) : (
          <ul className="ui-plain-list grading-records">
            {rows.map((row) => (
              <RecordRow
                key={row.id}
                title={[names.groups[row.group_id], row.title].filter(Boolean).join(" · ")}
                open={{ label: t("open"), onClick: () => select(row.id) }}
                badge={
                  <Badge
                    kind="status"
                    variant="plain"
                    tone={row.status === "draft" ? "info" : "neutral"}
                  >
                    {t(row.status)}
                  </Badge>
                }
              >
                <ValueGroup>
                  {names.subjects[row.subject_id] && (
                    <ValueText kind="subject">{names.subjects[row.subject_id]}</ValueText>
                  )}
                  {kind(row.kind) !== row.title && <ValueText>{kind(row.kind)}</ValueText>}
                  <DateText value={row.graded_on} />

                  <GradeWeightValue
                    weight={row.weight}
                    unmapped={!row.scale.some((mark) => row.scale_values?.[mark] != null)}
                  />
                </ValueGroup>
              </RecordRow>
            ))}
          </ul>
        )}
        <LoadMore {...list.continuation} />
      </Panel>
    </>
  );
}

export function AssessmentOptions({
  id,
  known,
  onClose,
}: {
  id: string;
  known?: AssessmentRead | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const detail = useAssessment(id, !known);
  const record = known ?? detail.data;
  const staff = can("grading.write") || can("grading.manage");
  const { query } = useGradebook(!staff);
  const names = useTeachingContext(record?.graded_on ?? today(), query.data);
  return (
    <Dialog open showCancel size="workspace" title={t("assessments")} onClose={onClose}>
      {record ? (
        <AssessmentDetail key={record.id} assessment={record} names={names} gradeQuery={query} />
      ) : (
        <Panel>
          {detail.isPending ? (
            <LoadingState layout="detail" />
          ) : detail.isError ? (
            <ErrorState error={detail.error} onRetry={detail.refetch} />
          ) : (
            <EmptyState title={t("assessmentUnavailable")} />
          )}
        </Panel>
      )}
    </Dialog>
  );
}
