import type { GradeRead } from "@bod/api-client";

import { zClassificationReviewDraftCreate } from "@bod/api-client/zod.gen";
import {
  Button,
  CommandForm,
  clampPageOffset,
  DatePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  rowLabel,
  Select,
  Textarea,
  TextContent,
  useAuthUser,
  usePermissions,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { academicQueries, useAcademicActions } from "../api";

export function ClassificationReviews({ grade }: { grade: GradeRead }) {
  const { t } = useTranslation("grading");
  const accounts = useRecordOptions("users");
  const user = useAuthUser();
  const course = useQuery(academicQueries.course(grade, true));
  const query = useQuery(
    academicQueries.reviews(grade.student_id, course.data?.school_year_id ?? ""),
  );
  const [creating, setCreating] = useState(false),
    [offset, setOffset] = useState(0);
  const rows = (query.data ?? []).filter(
    (row) =>
      row.school_year_id === course.data?.school_year_id &&
      row.subject_id === grade.subject_id &&
      row.period_from === grade.period_from &&
      row.period_to === grade.period_to,
  );
  const start = clampPageOffset(offset, rows.length, 20);
  return (
    <Panel stack>
      {creating && course.data && (
        <ReviewForm
          grade={grade}
          year={course.data.school_year_id}
          onClose={() => setCreating(false)}
        />
      )}
      <PanelHeader title={t("academic.reviews")} description={t("academic.reviewHint")} />
      <PanelToolbar>
        <Button disabled={!course.isSuccess} onClick={() => setCreating(true)}>
          {t("academic.createReview")}
        </Button>
      </PanelToolbar>
      {course.error ? (
        <ErrorState error={course.error} onRetry={() => course.refetch()} />
      ) : course.isPending || query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("academic.emptyReviews")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + 20).map((row) => (
            <RecordRow key={row.id} title={row.external_reference || t("academic.reviews")}>
              <DateText value={row.created_at} includeTime />
              <DetailList
                items={[
                  ...(row.classification_announced_on
                    ? [
                        {
                          key: "announced",
                          label: t("academic.announced"),
                          value: <DateText value={row.classification_announced_on} />,
                        },
                      ]
                    : []),
                  {
                    key: "assignee",
                    label: t("academic.assignee"),
                    value: !row.assigned_to
                      ? t("academic.unassigned")
                      : (() => {
                          const account = accounts.rows.find((item) => item.id === row.assigned_to);
                          return account
                            ? rowLabel(account)
                            : row.assigned_to === user?.id
                              ? t("academic.assignedToYou")
                              : t("academic.assigned");
                        })(),
                  },
                ]}
              />
              {row.note && <TextContent>{row.note}</TextContent>}
            </RecordRow>
          ))}
        </ul>
      )}
      <MoreRows offset={start} pageSize={20} total={rows.length} onChange={setOffset} />
    </Panel>
  );
}

function ReviewForm({
  grade,
  year,
  onClose,
}: {
  grade: GradeRead;
  year: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const accounts = useRecordOptions("users");
  const actions = useAcademicActions();
  const [v, set] = useState({ announced: "", reference: "", assignee: "", note: "" });
  return (
    <CommandForm
      recoverable
      title={t("academic.createReview")}
      values={v}
      onClose={onClose}
      onSubmit={() =>
        actions.review({
          student_id: grade.student_id,
          subject_id: grade.subject_id,
          school_year_id: year,
          period_from: grade.period_from,
          period_to: grade.period_to,
          classification_announced_on: v.announced || null,
          external_reference: v.reference.trim() || null,
          assigned_to: v.assignee || null,
          note: v.note.trim() || null,
        })
      }
    >
      <p>{t("academic.reviewHint")}</p>
      <FormGrid>
        <DatePicker
          label={t("academic.announced")}
          value={v.announced}
          onChange={(announced) => set({ ...v, announced })}
        />
        <Input
          maxLength={
            zClassificationReviewDraftCreate.shape.external_reference.unwrap().unwrap().maxLength ??
            undefined
          }
          label={t("academic.reference")}
          value={v.reference}
          onChange={(e) => set({ ...v, reference: e.target.value })}
        />
      </FormGrid>
      {can("users.manage") && (
        <Select
          searchable
          label={t("academic.assignee")}
          value={v.assignee}
          onValueChange={(assignee) => set({ ...v, assignee })}
        >
          <option value="">{t("academic.unassigned")}</option>
          {accounts.rows
            .filter((row) => row.is_active)
            .map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {rowLabel(row)}
              </option>
            ))}
        </Select>
      )}
      <Textarea
        maxLength={
          zClassificationReviewDraftCreate.shape.note.unwrap().unwrap().maxLength ?? undefined
        }
        label={t("academic.note")}
        value={v.note}
        onChange={(e) => set({ ...v, note: e.target.value })}
      />
    </CommandForm>
  );
}
