import type { AssessmentRead } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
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

import { useTeachingContext } from "../teaching/useTeachingContext";
import { AssessmentDetail } from "./AssessmentDetail";
import { AssessmentForm } from "./AssessmentForm";
import { useAssessment, useAssessments } from "./api";
export function AssessmentsView({ navigation }: { navigation: ReactNode }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const list = useAssessments();
  const [selected, select] = useQueryValue("assessment");
  const [created, setCreated] = useState<AssessmentRead | null>(null);
  const known =
    list.data?.find((row) => row.id === selected) ?? (created?.id === selected ? created : null);
  const detail = useAssessment(selected, !!selected && selected !== "new" && !known);
  const record = known ?? detail.data;
  const names = useTeachingContext(today());
  return (
    <ModuleLayout title={t("pageTitle")} navigation={navigation} contentKey={selected}>
      {selected === "new" ? (
        <AssessmentForm
          onClose={() => select("")}
          onSaved={(assessment) => {
            setCreated(assessment);
            list.setOffset(0);
            select(assessment.id);
          }}
        />
      ) : record ? (
        <AssessmentDetail key={record.id} assessment={record} onClose={() => select("")} />
      ) : selected ? (
        <Panel>
          <PanelHeader
            title={t("assessments")}
            actions={
              <Button variant="secondary" onClick={() => select("")}>
                {t("backToAssessments")}
              </Button>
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
            description={t("assessmentHint")}
            actions={
              (can("grading.write") || can("grading.manage")) && (
                <Button onClick={() => select("new")}>{t("newAssessment")}</Button>
              )
            }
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
                    <Button variant="secondary" onClick={() => select(row.id)}>
                      {t("open")}
                    </Button>
                  }
                >
                  <p>
                    {names.groups?.[row.group_id] ?? t("unknownGroup")}
                    {", "}
                    {names.subjects?.[row.subject_id] ?? t("unknownSubject")}
                  </p>
                  <p>
                    <DateText value={row.graded_on} />
                    {", "}
                    {t(row.status)}
                    {", "}
                    {t("weight")}: {String(row.weight)}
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
