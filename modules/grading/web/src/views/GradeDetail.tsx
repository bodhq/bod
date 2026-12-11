import type { GradeRead } from "@bod/api-client";

import {
  AsyncList,
  AttachmentButton,
  addDays,
  Button,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  TextContent,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useGradeActions, useGradeHistory } from "../api";
import { GradeAverage } from "../assessments/GradeAverage";
import { Retakes } from "../retakes/Retakes";
import { GradeChangeForm } from "./GradeForms";
export function GradeDetail({
  grade,
  identity,
  onClose,
}: {
  grade: GradeRead;
  identity: { student: string; subject: string; group: string; teacher?: string };
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const { t: coreT } = useTranslation();
  const can = usePermissions();
  const user = useAuthUser();
  const actions = useGradeActions();

  const [change, setChange] = useState<"correct" | "withdraw" | null>(null);
  const editable = can("grading.write") && (grade.created_by === user?.id || can("grading.manage"));
  const history = useGradeHistory(grade.id, editable);
  if (change)
    return <GradeChangeForm grade={grade} mode={change} onClose={() => setChange(null)} />;
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={coreT("copy.labelValue", { label: t("pageTitle"), value: grade.value })}
          description={identity.subject}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {coreT("common.close")}
            </Button>
          }
        />
        <DetailList
          items={[
            { key: "student", label: t("student"), value: identity.student },
            { key: "group", label: t("group"), value: identity.group },
            { key: "date", label: t("gradedOn"), value: <DateText value={grade.graded_on} /> },
            {
              key: "period",
              label: t("period"),
              value: (
                <>
                  <DateText value={grade.period_from} />
                  {" – "}
                  <DateText value={addDays(grade.period_to, -1)} />
                </>
              ),
            },
            { key: "status", label: t("status"), value: t(grade.status) },
            ...(identity.teacher
              ? [{ key: "teacher", label: t("teacher"), value: identity.teacher }]
              : []),
            {
              key: "created",
              label: t("createdAt"),
              value: <DateText value={grade.created_at} includeTime />,
            },
          ]}
        />
        <GradeAverage grade={grade} />
        {editable && <Retakes grade={grade} />}
        {grade.comment && (
          <DetailSection title={t("comment")}>
            <TextContent>{grade.comment}</TextContent>
          </DetailSection>
        )}
        {actions.isError && <ErrorState error={actions.error} />}
        <div className="page-actions">
          <AttachmentButton
            sourceType="student_grades"
            sourceId={grade.id}
            editable={editable}
            sourceLabel={identity.subject}
          />
          {editable && (
            <>
              {grade.status === "draft" && (
                <Button
                  isLoading={actions.isPending}
                  onClick={() =>
                    actions.publish(grade.id, { expected_revision: grade.revision }).catch(() => {})
                  }
                >
                  {t("publish")}
                </Button>
              )}
              {grade.status !== "withdrawn" && (
                <>
                  <Button
                    variant="secondary"
                    disabled={actions.isPending}
                    onClick={() => setChange("correct")}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    variant="secondary"
                    tone="danger"
                    disabled={actions.isPending}
                    onClick={() => setChange("withdraw")}
                  >
                    {t("withdraw")}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
        {editable && (
          <>
            <h3>{t("history")}</h3>
            <AsyncList
              state={queryContent(history)}
              onRetry={() => history.refetch()}
              label={t("history")}
              empty={<EmptyState title={t("empty")} />}
              getKey={(r) => r.id}
              className="ui-plain-list"
            >
              {(item) =>
                item.status === "loading" ? (
                  <RecordRow pending />
                ) : (
                  <RecordRow title={item.data.reason}>
                    <p>{String(item.data.data.value ?? "")}</p>
                    <DateText value={item.data.created_at} includeTime />
                  </RecordRow>
                )
              }
            </AsyncList>
            <Pagination
              offset={history.offset}
              count={history.data?.length ?? 0}
              pending={history.isFetching}
              onChange={history.setOffset}
            />
          </>
        )}
      </Panel>
    </div>
  );
}
