import type { AssessmentRead, GradeRead, OutcomeRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  DataTable,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  Select,
  SelectionButton,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useState } from "react";

import { GradeDetail } from "../views/GradeDetail";
import { type BatchRequest, useAssessmentActions, useAssessmentRoster, useOutcomes } from "./api";
import { BatchReview } from "./BatchReview";
import { OutcomeEditor } from "./OutcomeEditor";

type Entry = { value: string; comment: string };
export function AssessmentWorksheet({ assessment }: { assessment: AssessmentRead }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const user = useAuthUser();
  const editable =
    can("grading.manage") || (can("grading.write") && assessment.created_by === user?.id);
  const [offset, setOffset] = useState(0);
  const roster = useAssessmentRoster(assessment, offset, true);
  const outcomes = useOutcomes(assessment.id, editable);
  const actions = useAssessmentActions();
  const confirm = useConfirm();
  const [mode, setMode] = useState<"grades" | "outcomes">("grades");
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [reason, setReason] = useState("");
  const [batch, setBatch] = useState<BatchRequest | null>(null);
  const [selectedOutcome, setSelectedOutcome] = useState<OutcomeRead | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<GradeRead | null>(null);
  const dirty =
    Object.values(entries).some((entry) => !!entry.value || !!entry.comment) || !!reason;
  useUnsavedChanges(dirty);
  const students = roster.data?.students ?? [];
  const names = Object.fromEntries(students.map((student) => [student.student_id, student.name]));
  if (selectedGrade)
    return (
      <GradeDetail
        grade={selectedGrade}
        identity={{
          student: names[selectedGrade.student_id] ?? t("unknownPerson"),
          subject: roster.data?.subject_name ?? t("unknownSubject"),
          group: roster.data?.group_name ?? t("unknownGroup"),
        }}
        onClose={() => setSelectedGrade(null)}
      />
    );
  if (selectedOutcome)
    return (
      <OutcomeEditor
        assessmentId={assessment.id}
        outcome={selectedOutcome}
        name={names[selectedOutcome.student_id] ?? t("unknownPerson")}
        onClose={() => setSelectedOutcome(null)}
      />
    );
  if (batch)
    return (
      <BatchReview
        assessmentId={assessment.id}
        batch={batch}
        names={names}
        onClose={() => setBatch(null)}
        onSaved={() => {
          setEntries({});
          setReason("");
          setBatch(null);
        }}
      />
    );
  const newEntries = students.flatMap((student) => {
    const entry = entries[student.student_id];
    return entry?.value
      ? [{ student_id: student.student_id, value: entry.value, comment: entry.comment || null }]
      : [];
  });
  const grades = students.flatMap((student) =>
    student.grades.filter(
      (grade) => grade.assessment_id === assessment.id && grade.status === "draft",
    ),
  );
  const visibleOutcomes =
    outcomes.data?.filter(
      (outcome) => names[outcome.student_id] && outcome.status !== "void" && !outcome.published,
    ) ?? [];
  function update(id: string, patch: Partial<Entry>) {
    setEntries((current) => ({
      ...current,
      [id]: { value: current[id]?.value ?? "", comment: current[id]?.comment ?? "", ...patch },
    }));
  }
  return (
    <Panel>
      <PanelHeader title={t("assessmentResults")} description={t("groupOnDate")} />
      <div className="ui-stack">
        <ChoiceGroup
          label={t("assessmentResults")}
          value={mode}
          disabled={dirty}
          onChange={setMode}
          options={[
            { value: "grades", label: t("gradesMode") },
            { value: "outcomes", label: t("outcomesMode") },
          ]}
        />
        {roster.isPending || (editable && outcomes.isPending) ? (
          <LoadingState layout="list" />
        ) : roster.isError || (editable && outcomes.isError) ? (
          <ErrorState
            error={roster.error ?? outcomes.error}
            onRetry={() => {
              void roster.refetch();
              void outcomes.refetch();
            }}
          />
        ) : (
          <>
            <DataTable
              label={t("resultsOf", { title: assessment.title })}
              rows={students}
              getKey={(student) => student.student_id}
              columns={[
                {
                  key: "student",
                  label: t("student"),
                  render: (student) => <strong>{student.name}</strong>,
                },
                {
                  key: "existing",
                  label: t("existingResult"),
                  render: (student) => {
                    const grade = student.grades.find(
                      (item) => item.assessment_id === assessment.id && item.status !== "withdrawn",
                    );
                    const outcome = outcomes.data?.find(
                      (item) => item.student_id === student.student_id && item.status !== "void",
                    );
                    return grade ? (
                      <SelectionButton
                        selected={false}
                        contentClassName="grading-mark"
                        disabled={dirty}
                        onClick={() => setSelectedGrade(grade)}
                      >
                        <strong>{grade.value}</strong>
                        <small>{t(grade.status)}</small>
                      </SelectionButton>
                    ) : outcome ? (
                      <div className="ui-stack">
                        <p>
                          {t(outcome.status)}, {t(outcome.published ? "published" : "draft")}
                        </p>
                        {outcome.note && <p>{outcome.note}</p>}
                        {editable && (
                          <div className="page-actions">
                            <Button
                              variant="secondary"
                              disabled={dirty}
                              onClick={() => setSelectedOutcome(outcome)}
                            >
                              {t("editOutcome")}
                            </Button>
                            {!outcome.published && (
                              <Button
                                variant="secondary"
                                disabled={dirty || actions.isPending}
                                onClick={() =>
                                  confirm({
                                    title: t("publish"),
                                    description: t("batchPublicationHint"),
                                    confirmLabel: t("publish"),
                                    onConfirm: () => actions.publishOutcome(assessment.id, outcome),
                                  })
                                }
                              >
                                {t("publish")}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span>{t("noResult")}</span>
                    );
                  },
                },
                ...(editable
                  ? [
                      {
                        key: "entry",
                        label: t("newResult"),
                        render: (student: (typeof students)[number]) => {
                          const hasGrade = student.grades.some(
                            (grade) =>
                              grade.assessment_id === assessment.id && grade.status !== "withdrawn",
                          );
                          const hasOutcome = outcomes.data?.some(
                            (item) =>
                              item.student_id === student.student_id && item.status !== "void",
                          );
                          if (hasGrade || hasOutcome) return null;
                          return (
                            <Select
                              label={t("selectResult", { name: student.name })}
                              value={entries[student.student_id]?.value ?? ""}
                              onValueChange={(value) => update(student.student_id, { value })}
                            >
                              <option value="">{t("noResult")}</option>
                              {mode === "grades"
                                ? assessment.scale.map((value) => (
                                    <option key={value} value={value}>
                                      {value}
                                    </option>
                                  ))
                                : (["absent", "not_graded"] as const).map((value) => (
                                    <option key={value} value={value}>
                                      {t(value)}
                                    </option>
                                  ))}
                            </Select>
                          );
                        },
                      },
                      {
                        key: "comment",
                        label: t("comment"),
                        render: (student: (typeof students)[number]) =>
                          entries[student.student_id]?.value ? (
                            <Input
                              label={t("selectComment", { name: student.name })}
                              value={entries[student.student_id]?.comment ?? ""}
                              maxLength={10000}
                              onChange={(event) =>
                                update(student.student_id, { comment: event.target.value })
                              }
                            />
                          ) : null,
                      },
                    ]
                  : []),
              ]}
            />
            <Pagination
              offset={offset}
              count={students.length}
              pending={roster.isFetching || dirty}
              onChange={setOffset}
            />
            {editable && (
              <>
                {mode === "outcomes" && newEntries.length > 0 && (
                  <Input
                    label={t("reason")}
                    value={reason}
                    required
                    maxLength={1000}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
                {dirty && (
                  <FormActions
                    onCancel={() => {
                      setEntries({});
                      setReason("");
                    }}
                    dirty={dirty}
                    pending={false}
                    submitLabel={t("batchPreview")}
                    disabled={!newEntries.length || (mode === "outcomes" && !reason.trim())}
                    onSubmit={() =>
                      setBatch(
                        mode === "grades"
                          ? { kind: "grades", entries: newEntries }
                          : {
                              kind: "outcomes",
                              reason,
                              entries: newEntries.map((entry) => ({
                                student_id: entry.student_id,
                                status: entry.value as "absent" | "not_graded",
                                note: entry.comment,
                              })),
                            },
                      )
                    }
                  />
                )}
                {!dirty && (
                  <div className="page-actions">
                    <Button
                      variant="secondary"
                      disabled={mode === "grades" ? !grades.length : !visibleOutcomes.length}
                      onClick={() =>
                        setBatch(
                          mode === "grades"
                            ? { kind: "publish-grades", gradeIds: grades.map((grade) => grade.id) }
                            : {
                                kind: "publish-outcomes",
                                outcomeIds: visibleOutcomes.map((outcome) => outcome.id),
                              },
                        )
                      }
                    >
                      {t("batchPublish")}
                    </Button>
                  </div>
                )}
                <p>{t("batchMixedHint")}</p>
              </>
            )}
          </>
        )}
        {actions.isError && <ErrorState error={actions.error} />}
      </div>
    </Panel>
  );
}
