import type { AssessmentRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  today,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useGradebook } from "../../gradebook/hooks/useGradebook";
import { useTeachingContext } from "../../teaching/hooks/useTeachingContext";
import { useAssessment, useAssessments } from "../api";
import { AssessmentDetail } from "../components/AssessmentDetail";
import { AssessmentForm, useAssessmentKind } from "../components/AssessmentForm";
import { GradeWeightValue } from "../components/GradeWeight";
export function AssessmentsView({ navigation }: { navigation: ReactNode }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const kind = useAssessmentKind();
  const list = useAssessments();
  const [selected, select] = useQueryValue("assessment");
  const [created, setCreated] = useState<AssessmentRead | null>(null);
  const known =
    list.data?.find((row) => row.id === selected) ?? (created?.id === selected ? created : null);
  const detail = useAssessment(selected, !!selected && selected !== "new" && !known);
  const record = known ?? detail.data;
  const staff = can("grading.write") || can("grading.manage");
  const { query } = useGradebook(!staff);
  const names = useTeachingContext(record?.graded_on ?? today(), query.data);
  return (
    <ModuleLayout title={t("pageTitle")} navigation={navigation} contentKey={selected}>
      {selected === "new" && staff ? (
        <AssessmentForm
          onClose={() => select("")}
          onSaved={(assessment) => {
            setCreated(assessment);
            list.setOffset(0);
            select(assessment.id);
          }}
        />
      ) : record ? (
        <AssessmentDetail
          key={record.id}
          assessment={record}
          names={names}
          gradeQuery={query}
          onClose={() => select("")}
        />
      ) : selected ? (
        <Panel>
          <PanelHeader
            title={t("assessments")}
            actions={
              <NavigationButton size="default" onClick={() => select("")}>
                {t("backToAssessments")}
              </NavigationButton>
            }
          />
          {detail.isPending ? (
            <LoadingState layout="detail" />
          ) : detail.isError ? (
            <ErrorState error={detail.error} onRetry={detail.refetch} />
          ) : (
            <EmptyState title={t("assessmentUnavailable")} />
          )}
        </Panel>
      ) : (
        <Panel>
          <PanelHeader
            title={t("assessments")}
            description={staff ? t("assessmentHint") : undefined}
            actions={staff && <Button onClick={() => select("new")}>{t("newAssessment")}</Button>}
          />
          {list.isPending ? (
            <LoadingState layout="list" />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={list.refetch} />
          ) : !list.data?.length ? (
            <EmptyState title={t("noAssessments")} />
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
                    {[names.groups[row.group_id], names.subjects[row.subject_id]]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  <p>
                    {kind(row.kind)}
                    {", "}
                    <DateText value={row.graded_on} />
                    {", "}
                    {t(row.status)}
                    {", "}
                    <GradeWeightValue
                      weight={row.weight}
                      unmapped={!row.scale.some((mark) => row.scale_values?.[mark] != null)}
                    />
                  </p>
                </RecordRow>
              ))}
            </ul>
          )}
          <Pagination
            offset={list.offset}
            count={list.data?.length ?? 0}
            pending={list.isFetching}
            onChange={(offset) => {
              select("");
              list.setOffset(offset);
            }}
          />
        </Panel>
      )}
    </ModuleLayout>
  );
}
