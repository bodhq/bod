import type { AssessmentRead, OutcomeRead } from "@bod/api-client";

import { zBatchGradeEntry, zBatchOutcomeConfirm } from "@bod/api-client/zod.gen";
import {
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  DataTable,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  Select,
  Stack,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { X } from "lucide-react";
import { useState } from "react";

import { GradeDetail } from "../../gradebook/components/GradeDetail";
import { GradePreview } from "../../gradebook/components/GradePreview";
import { useGradeIdentities } from "../../gradebook/hooks/useGradebook";
import { RosterProgress } from "../../workspace/components/RosterProgress";
import { type BatchRequest, useAssessmentActions, useAssessmentRoster, useOutcomes } from "../api";
import { BatchReview } from "./BatchReview";
import { isStandardScale, standardScale } from "./GradeWeight";
import { OutcomeEditor } from "./OutcomeEditor";

type Entry = { value: string; comment: string };

export function AssessmentWorksheet({ assessment }: { assessment: AssessmentRead }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const user = useAuthUser();
  const editable =
    can("grading.manage") || (can("grading.write") && assessment.created_by === user?.id);
  const [incompleteOnly, setIncompleteOnly] = useState(false);

  const roster = useAssessmentRoster(assessment, true);
  const outcomes = useOutcomes(assessment.id, editable);
  const actions = useAssessmentActions();
  const confirm = useConfirm();
  const [mode, setMode] = useState<"grades" | "outcomes">("grades");
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [reason, setReason] = useState("");
  const [batch, setBatch] = useState<BatchRequest | null>(null);
  const [selectedOutcome, setSelectedOutcome] = useState<OutcomeRead | null>(null);
  const [gradeId, setGradeId] = useState("");
  const dirty =
    Object.values(entries).some((entry) => !!entry.value || !!entry.comment) || !!reason;
  useUnsavedChanges(dirty);
  const students = roster.data?.students ?? [];
  const displayNames = new Map(students.map((student) => [student.student_id, student.name]));
  const { studentLabel } = useGradeIdentities(
    [...displayNames.keys()],
    (id) => displayNames.get(id) ?? t("unknownPerson"),
  );
  const names = Object.fromEntries(
    students.map(({ student_id }) => [student_id, studentLabel(student_id)]),
  );
  const records = students.flatMap((student) => student.grades);
  const selectedGrade = records.find((item) => item.id === gradeId);
  const existing = new Set(
    (outcomes.data ?? []).filter((row) => row.status !== "void").map((row) => row.student_id),
  );
  for (const student of students)
    if (
      student.grades.some(
        (grade) => grade.assessment_id === assessment.id && grade.status !== "withdrawn",
      )
    )
      existing.add(student.student_id);
  const missing = students.filter((student) => !existing.has(student.student_id));
  const pendingCount = missing.filter((student) => !entries[student.student_id]?.value).length;
  const progress = t("worksheetProgress", {
    count: students.length - pendingCount,
    total: students.length,
  });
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
    <Panel className="grading-worksheet">
      {selectedGrade && (
        <GradeDetail
          grade={selectedGrade}
          withinAssessment
          records={records}
          identity={{
            student: names[selectedGrade.student_id] ?? t("unknownPerson"),
            subject: roster.data?.subject_name ?? t("unknownSubject"),
            group: roster.data?.group_name ?? t("unknownGroup"),
            teacher: selectedGrade.teacher_name ?? undefined,
          }}
          onClose={() => setGradeId("")}
        />
      )}
      {selectedOutcome && (
        <OutcomeEditor
          assessmentId={assessment.id}
          outcome={selectedOutcome}
          name={names[selectedOutcome.student_id] ?? t("unknownPerson")}
          onClose={() => setSelectedOutcome(null)}
        />
      )}
      {batch && (
        <BatchReview
          assessmentId={assessment.id}
          batch={batch}
          names={names}
          grades={records}
          outcomes={outcomes.data ?? []}
          onClose={() => {
            setBatch(null);
            void roster.refetch();
            if (editable) void outcomes.refetch();
          }}
          onSaved={() => {
            setEntries({});
            setReason("");
            setBatch(null);
          }}
        />
      )}

      <PanelHeader title={t("assessmentResults")} description={t("groupOnDate")} />
      <PanelToolbar>
        {editable &&
        !dirty &&
        (mode === "grades" ? grades.length > 0 : visibleOutcomes.length > 0) ? (
          <Button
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
            {t("batchPublish", {
              count: mode === "grades" ? grades.length : visibleOutcomes.length,
            })}
          </Button>
        ) : undefined}
      </PanelToolbar>
      <Stack>
        <div className="grading-toolbar">
          <ChoiceGroup
            stretch={false}
            layout="wrap"
            variant="filter"
            label={t("assessmentResults")}
            value={mode}
            disabled={dirty}
            onChange={setMode}
            options={[
              { value: "grades", label: t("gradesMode") },
              { value: "outcomes", label: t("outcomesMode") },
            ]}
          />
          {editable && mode === "grades" && isStandardScale(assessment.scale) && (
            <span className="grading-caption">{t("batchKeys")}</span>
          )}
        </div>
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
            {editable && students.length > 0 && (
              <RosterProgress
                label={progress}
                done={students.length - pendingCount}
                total={students.length}
              >
                <Checkbox
                  label={t("worksheetOpen", { count: missing.length })}
                  checked={incompleteOnly && missing.length > 0}
                  disabled={!missing.length}
                  onChange={(event) => setIncompleteOnly(event.target.checked)}
                />
              </RosterProgress>
            )}
            <DataTable
              compact
              label={t("resultsOf", { title: assessment.title })}
              rows={editable && incompleteOnly && missing.length ? missing : students}
              getKey={(student) => student.student_id}
              columns={[
                {
                  key: "student",
                  label: t("student"),
                  render: (student) => <strong>{names[student.student_id]}</strong>,
                },
                {
                  key: "existing",
                  label: mode === "grades" ? t("gradesMode") : t("outcomesMode"),
                  render: (student) => {
                    const grade = student.grades.find(
                      (item) => item.assessment_id === assessment.id && item.status !== "withdrawn",
                    );
                    const outcome = outcomes.data?.find(
                      (item) => item.student_id === student.student_id && item.status !== "void",
                    );
                    return grade ? (
                      <GradePreview
                        variant="quiet"
                        grade={grade}
                        student={names[student.student_id]}
                        contentClassName="grading-mark"
                        disabled={dirty}
                        onOpen={() => setGradeId(grade.id)}
                      >
                        <strong>{grade.value}</strong>
                        <Badge kind="status" variant="plain">
                          {t(grade.status)}
                        </Badge>
                      </GradePreview>
                    ) : outcome ? (
                      <Stack>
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
                                    feedback: "published",
                                    onConfirm: () => actions.publishOutcome(assessment.id, outcome),
                                  })
                                }
                              >
                                {t("publish")}
                              </Button>
                            )}
                          </div>
                        )}
                      </Stack>
                    ) : editable ? (
                      <ResultInput
                        name={studentLabel(student.student_id)}
                        scale={assessment.scale}
                        mode={mode}
                        entry={entries[student.student_id]}
                        onChange={(value) =>
                          update(student.student_id, value ? { value } : { value: "", comment: "" })
                        }
                      />
                    ) : (
                      <span>{t("noResult")}</span>
                    );
                  },
                },
                ...(editable
                  ? [
                      {
                        key: "comment",
                        label: t("comment"),
                        render: (student: (typeof students)[number]) =>
                          entries[student.student_id]?.value ? (
                            <div className="grading-comment">
                              <Input
                                aria-label={t("selectComment", {
                                  name: names[student.student_id] ?? t("unknownPerson"),
                                })}
                                placeholder={t("feedbackHint")}
                                value={entries[student.student_id]?.comment ?? ""}
                                maxLength={
                                  zBatchGradeEntry.shape.comment.unwrap().unwrap().maxLength ??
                                  undefined
                                }
                                onChange={(event) =>
                                  update(student.student_id, { comment: event.target.value })
                                }
                              />
                              <NavigationButton
                                aria-label={t("clearMark", {
                                  name: names[student.student_id] ?? t("unknownPerson"),
                                })}
                                onClick={(event) => {
                                  event.currentTarget
                                    .closest("tr")
                                    ?.querySelector<HTMLInputElement>(
                                      ".grading-cell-input input:checked",
                                    )
                                    ?.focus();
                                  update(student.student_id, { value: "", comment: "" });
                                }}
                              >
                                <X size={16} aria-hidden="true" />
                              </NavigationButton>
                            </div>
                          ) : (
                            student.grades.find(
                              (g) => g.assessment_id === assessment.id && g.status !== "withdrawn",
                            )?.comment
                          ),
                      },
                    ]
                  : []),
              ]}
            />
            <LoadMore {...roster.continuation} />
            {editable && (
              <>
                {mode === "outcomes" && newEntries.length > 0 && (
                  <Input
                    label={t("reason")}
                    value={reason}
                    required
                    maxLength={zBatchOutcomeConfirm.shape.reason.maxLength ?? undefined}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
                {dirty && (
                  <FormActions
                    sticky
                    status={
                      <span role="status">
                        {t("worksheetCount", {
                          count: newEntries.length,
                          total: students.length,
                        })}
                      </span>
                    }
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
                {dirty && mode === "outcomes" && <small>{t("batchMixedHint")}</small>}
              </>
            )}
          </>
        )}
        {actions.isError && <ErrorState error={actions.error} />}
      </Stack>
    </Panel>
  );
}

function ResultInput({
  name,
  scale,
  mode,
  entry,
  onChange,
}: {
  name: string;
  scale: string[];
  mode: "grades" | "outcomes";
  entry?: Entry;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("grading");
  const value = entry?.value ?? "";
  const title = t("selectResult", { name });
  if (mode === "grades" && !isStandardScale(scale))
    return (
      <Select aria-label={title} value={value} onValueChange={onChange}>
        <option value="">{t("noResult")}</option>
        {scale.map((mark) => (
          <option key={mark} value={mark}>
            {mark}
          </option>
        ))}
      </Select>
    );
  const choices =
    mode === "grades"
      ? standardScale.map((mark) => ({ value: mark, label: mark }))
      : (["absent", "not_graded"] as const).map((mark) => ({ value: mark, label: t(mark) }));
  return (
    <div
      className="grading-cell-input"
      onKeyDownCapture={(e) => {
        if (
          !(e.target instanceof HTMLInputElement) ||
          e.target.type !== "radio" ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.nativeEvent.isComposing
        )
          return;
        if (mode === "grades" && standardScale.includes(e.key)) {
          e.preventDefault();
          onChange(e.key);
          e.currentTarget.querySelector<HTMLInputElement>(`input[value="${e.key}"]`)?.focus();
        } else if (e.key === "Enter") {
          e.preventDefault();
          const fields = Array.from(
            e.currentTarget.closest("table")?.querySelectorAll(".grading-cell-input") ?? [],
          );
          const target = fields[fields.indexOf(e.currentTarget) + (e.shiftKey ? -1 : 1)];
          target?.querySelector<HTMLInputElement>('input[tabindex="0"]')?.focus();
        } else if (e.key === "Backspace" || e.key === "Delete") {
          e.preventDefault();
          onChange("");
        }
      }}
    >
      <ChoiceGroup
        label={title}
        value={value}
        stretch={false}
        optionContext={name}
        onChange={onChange}
        options={choices}
      />
    </div>
  );
}
