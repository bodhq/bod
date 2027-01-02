import type { AdjustmentRead, GradeRead } from "@bod/api-client";

import { zAdjustmentCreate, zRevokeAdjustment } from "@bod/api-client/zod.gen";
import {
  addDays,
  Button,
  Checkbox,
  CommandForm,
  clampPageOffset,
  DateRangePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Textarea,
  TextContent,
  useAuthUser,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { lastPeriodDay } from "../../assessments/period";
import { academicQueries, useAcademicActions } from "../api";

export function Adjustments({ grade }: { grade: GradeRead }) {
  const can = usePermissions();
  const user = useAuthUser();
  const manage = can("grading.adjustments.manage");
  if (!manage && !(schoolRole(user) === "teacher" && can("grading.write"))) return null;
  const scope = [
    user?.id,
    manage,
    grade.student_id,
    grade.group_id,
    grade.subject_id,
    grade.period_from,
    grade.period_to,
    grade.graded_on,
  ];
  return <AdjustmentPanel key={JSON.stringify(scope)} grade={grade} manage={manage} />;
}

function AdjustmentPanel({ grade, manage }: { grade: GradeRead; manage: boolean }) {
  const { t } = useTranslation("grading");
  const course = useQuery(academicQueries.course(grade, manage));
  const managed = useQuery(academicQueries.adjustments(grade.student_id, manage && !!course.data));
  const teaching = useQuery(academicQueries.teachingAdjustments(grade, !manage));
  const query = manage ? managed : teaching;
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<AdjustmentRead | null>(null);
  const [offset, setOffset] = useState(0);
  const rows = manage
    ? (managed.data ?? []).filter(
        (row) =>
          row.school_year_id === course.data?.school_year_id &&
          (!row.subject_id || row.subject_id === grade.subject_id),
      )
    : (teaching.data ?? []);
  const start = clampPageOffset(offset, rows.length, 20);
  return (
    <Panel stack>
      {creating && course.data && (
        <AdjustmentForm
          grade={grade}
          year={course.data.school_year_id}
          onClose={() => setCreating(false)}
        />
      )}
      <PanelHeader title={t("academic.adjustments")} description={t("academic.adjustmentHint")} />
      <PanelToolbar>
        {manage && (
          <Button disabled={!course.isSuccess} onClick={() => setCreating(true)}>
            {t("academic.createAdjustment")}
          </Button>
        )}
      </PanelToolbar>
      {manage && course.error ? (
        <ErrorState error={course.error} onRetry={() => course.refetch()} />
      ) : (manage && course.isPending) || query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("academic.emptyAdjustments")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + 20).map((row) => {
            const record = manage ? managed.data?.find((item) => item.id === row.id) : undefined;
            return (
              <RecordRow
                key={row.id}
                title={t(row.subject_id ? "academic.courseOnly" : "academic.allSubjects")}
                actions={
                  manage &&
                  record &&
                  !record.revoked_at && (
                    <Button variant="secondary" tone="danger" onClick={() => setRevoking(record)}>
                      {t("academic.revoke")}
                    </Button>
                  )
                }
              >
                <DetailList
                  items={[
                    {
                      key: "validity",
                      label: t("academic.validity"),
                      value: (
                        <>
                          <DateText value={row.valid_from} />
                          {" – "}
                          <DateText value={addDays(row.valid_to, -1)} />
                        </>
                      ),
                    },
                  ]}
                />
                <TextContent>{row.instructions}</TextContent>
                {record?.source_reference && <p>{record.source_reference}</p>}
                {record?.revoked_at && (
                  <>
                    <ValueText>{t("academic.revoked")}</ValueText>
                    <DateText value={record.revoked_at} includeTime />
                    {record.revocation_reason && (
                      <TextContent>{record.revocation_reason}</TextContent>
                    )}
                  </>
                )}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <MoreRows offset={start} pageSize={20} total={rows.length} onChange={setOffset} />
      {revoking && <RevokeForm row={revoking} onClose={() => setRevoking(null)} />}
    </Panel>
  );
}

function AdjustmentForm({
  grade,
  year,
  onClose,
}: {
  grade: GradeRead;
  year: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const actions = useAcademicActions();
  const [v, set] = useState({
    from: grade.period_from,
    to: lastPeriodDay(grade),
    all: false,
    instructions: "",
    source: "",
  });
  return (
    <CommandForm
      recoverable
      title={t("academic.createAdjustment")}
      values={v}
      onClose={onClose}
      disabled={!v.from || !v.to || v.from > v.to || !v.instructions.trim()}
      onSubmit={() =>
        actions.adjustment({
          student_id: grade.student_id,
          school_year_id: year,
          subject_id: v.all ? null : grade.subject_id,
          valid_from: v.from,
          valid_to: addDays(v.to, 1),
          instructions: v.instructions.trim(),
          source_reference: v.source.trim() || null,
        })
      }
    >
      <p>{t("academic.adjustmentHint")}</p>
      <DateRangePicker
        label={t("academic.validity")}
        value={{ from: v.from, to: v.to }}
        onChange={(range) => set({ ...v, ...range })}
      />
      <Checkbox
        label={t("academic.allSubjects")}
        checked={v.all}
        onChange={(e) => set({ ...v, all: e.target.checked })}
      />
      <Textarea
        required
        maxLength={zAdjustmentCreate.shape.instructions.maxLength ?? undefined}
        label={t("academic.instructions")}
        value={v.instructions}
        onChange={(e) => set({ ...v, instructions: e.target.value })}
      />
      <Input
        maxLength={
          zAdjustmentCreate.shape.source_reference.unwrap().unwrap().maxLength ?? undefined
        }
        label={t("academic.adjustmentSource")}
        value={v.source}
        onChange={(e) => set({ ...v, source: e.target.value })}
      />
    </CommandForm>
  );
}

function RevokeForm({ row, onClose }: { row: AdjustmentRead; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const actions = useAcademicActions();
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t("academic.revoke")}
      submitTone="danger"
      values={reason}
      onClose={onClose}
      disabled={!reason.trim()}
      onSubmit={() =>
        actions.revoke(row.id, { expected_revision: row.revision, reason: reason.trim() })
      }
    >
      <DetailList
        items={[
          {
            key: "instructions",
            label: t("academic.instructions"),
            value: <TextContent>{row.instructions}</TextContent>,
          },
        ]}
      />
      <Textarea
        required
        maxLength={zRevokeAdjustment.shape.reason.maxLength ?? undefined}
        label={t("academic.revokeReason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </CommandForm>
  );
}
