import type { GradeRead } from "@bod/api-client";

import {
  Badge,
  Button,
  ChoiceGroup,
  ClearFiltersButton,
  CreateButton,
  DataTable,
  DatePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  toast,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useScrollEdges,
  useTranslation,
  ValueText,
} from "@bod/core";
import { Plus } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";

import { AssessmentForm } from "../../assessments/components/AssessmentForm";
import {
  formatWeight,
  GradeWeightIcon,
  GradeWeightValue,
  useGradeLabel,
} from "../../assessments/components/GradeWeight";
import { GradePreview } from "../../gradebook/components/GradePreview";
import { BookCourse } from "../../teaching/components/BookCourse";
import { type GradePeriod, useTeachingBook } from "../../teaching/hooks/useTeachingBook";
import { DraftPublication } from "../components/DraftPublication";
import { GradeEntry } from "../components/GradeEntry";
import { GradeForm } from "../components/GradeForms";
import { PeriodAverage } from "../components/PeriodAverage";

type Entry = { student: string; weight: string; initialMark?: string; period?: GradePeriod };

import { RosterProgress } from "../../workspace/components/RosterProgress";

export function TeacherBook({
  grades,
  search,
  setSearch,
}: {
  grades: GradeRead[];
  search: string;
  setSearch: (value: string) => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const label = useGradeLabel();
  const model = useTeachingBook(grades, search, setSearch);
  const {
    selectedGroup: group,
    selectedSubject: subject,
    day,
    view,
    rows,
    visible,
    studentLabel,
    choice,
    teacher,
    period,
  } = model;
  const [create, setCreate] = useState<"single" | "shared" | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [savedFor, setSavedFor] = useState("");
  const book = useRef<HTMLElement>(null);
  const bookRef = useScrollEdges(book, "horizontal");
  const [, setAssessment] = useQueryValue("assessment");
  const [, select] = useQueryValue("grade");
  const user = useAuthUser();
  const canWrite = can("grading.write");
  const enabled = canWrite && model.ready;
  const busy = canWrite && !!entry;
  const dates = model.dates;
  const drafts = visible
    .filter(
      (g) =>
        g.status === "draft" &&
        rows.includes(g.student_id) &&
        (g.created_by === user?.id || can("grading.manage")),
    )
    .map((grade) => ({ grade, name: studentLabel(grade.student_id) }));
  const averages = new Map<string, Map<string, GradeRead>>();
  for (const grade of model.courseGrades) {
    if (grade.status !== "published") continue;
    const periods = averages.get(grade.student_id) ?? new Map<string, GradeRead>();
    periods.set(`${grade.period_from}:${grade.period_to}`, grade);
    averages.set(grade.student_id, periods);
  }
  const multiplePeriods =
    new Set(
      model.courseGrades
        .filter((g) => g.status === "published")
        .map((g) => `${g.period_from}:${g.period_to}`),
    ).size > 1;
  const firstUngraded = model.ungraded[0];
  const eligible = (id: string) => enabled && model.members.has(id);
  const next = entry && enabled ? model.nextUngraded(entry.student) : undefined;
  function openEntry(student: string, initialMark = "") {
    if (busy || !eligible(student)) return;
    model.pinCourse();
    setSavedFor("");
    setEntry({ student, weight: "1", initialMark, period });
  }
  function closeEntry() {
    setEntry(null);
    requestAnimationFrame(() =>
      book.current
        ?.querySelector<HTMLButtonElement>(`button[data-student="${entry?.student}"]`)
        ?.focus(),
    );
  }
  return (
    <Panel className="grading-teacher">
      {create === "shared" && (
        <AssessmentForm
          initial={{ group, subject, date: day, period }}
          onClose={() => setCreate(null)}
          onSaved={(assessment) => {
            setCreate(null);
            setAssessment(assessment.id, {
              group: assessment.group_id,
              subject: assessment.subject_id,
              grade: "",
              gradeTools: "",
            });
          }}
        />
      )}
      {create === "single" && canWrite && (
        <GradeForm
          initialGroup={group}
          initialSubject={subject}
          initialDate={day}
          initialPeriod={period}
          initialStudent={model.student || (model.search && rows.length === 1 ? rows[0] : "")}
          onClose={() => setCreate(null)}
        />
      )}

      <PanelHeader
        variant="page"
        title={t("gradebook")}
        description={
          canWrite
            ? enabled && <span className="grading-caption">{t("quickKeys")}</span>
            : t("manageGradesOnly")
        }
        actions={
          <>
            {canWrite && <DraftPublication drafts={drafts} disabled={busy} />}
            {canWrite && (
              <Button
                variant="secondary"
                disabled={busy || !enabled}
                title={t("detailedEntry")}
                onClick={() => setCreate("single")}
              >
                {t("singleMark")}
              </Button>
            )}
            <CreateButton
              variant={canWrite && drafts.length ? "secondary" : "primary"}
              disabled={busy || (teacher && !choice)}
              onClick={() => setCreate("shared")}
            >
              {t("newAssessment")}
            </CreateButton>
          </>
        }
      />
      <FormGrid layout="filters">
        <BookCourse model={model} busy={busy} />
        <DatePicker
          disabled={busy}
          label={t("entryDate")}
          value={day}
          onChange={(value) => {
            if (value) {
              model.setDay(value);
            }
          }}
          required
        />
        <Input
          label={t("findStudent")}
          disabled={busy}
          type="search"
          value={model.search}
          onChange={(e) => model.setSearch(e.target.value)}
        />
      </FormGrid>
      <ChoiceGroup
        variant="filter"
        layout="grid"
        label={t("status")}
        disabled={busy}
        value={view}
        onChange={(value) => model.setView(value, { grade: "" })}
        options={[
          { value: "all", label: t("allGrades") },
          { value: "current", label: t("currentGrades") },
          { value: "draft", label: t("draft") },
          { value: "withdrawn", label: t("withdrawnGrades") },
        ]}
      />
      {model.student && (
        <ClearFiltersButton disabled={busy} onClick={model.clearStudent}>
          {t("resetStudents")}
        </ClearFiltersButton>
      )}
      {teacher && model.choices.isError ? (
        <ErrorState error={model.choices.error} onRetry={model.choices.refetch} />
      ) : model.loading ? (
        <LoadingState layout="list" />
      ) : !rows.length ? (
        <EmptyState
          title={model.search ? t("noStudent") : t("empty")}
          description={
            !model.search ? t(teacher && !choice ? "noTeaching" : "emptyBookHint") : undefined
          }
          action={
            model.search ? (
              <ClearFiltersButton onClick={() => model.setSearch("")}>
                {t("resetStudents")}
              </ClearFiltersButton>
            ) : undefined
          }
        />
      ) : (
        <>
          {enabled && model.rosterSize > 0 && (
            <RosterProgress
              done={model.rosterSize - model.ungraded.length}
              total={model.rosterSize}
              label={t("dayProgress", {
                done: model.rosterSize - model.ungraded.length,
                total: model.rosterSize,
              })}
            >
              {firstUngraded && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => openEntry(firstUngraded)}
                >
                  {t("gradeNext", { name: studentLabel(firstUngraded) })}
                </Button>
              )}
            </RosterProgress>
          )}
          {teacher && !choice && <p role="status">{t("historicalTeaching")}</p>}
          {averages.size > 0 && (
            <small className="grading-caption">
              {t(teacher ? "averageScopeTeaching" : "averageScopeBook")}
            </small>
          )}
          <section
            data-entry={rows.some(eligible) || undefined}
            data-averages={averages.size > 0 || undefined}
            data-sparse={dates.length <= 2 || undefined}
            aria-label={t("gradebook")}
            className="grading-book"
            ref={bookRef}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: posuvna tabulka musi jit ovladat klavesnici
            tabIndex={0}
            style={{ "--grading-columns": dates.length } as CSSProperties}
          >
            <DataTable
              compact
              label={t("gradebook")}
              rows={rows.map((id) => ({ id }))}
              getKey={(row) => row.id}
              rowDetail={(row) =>
                canWrite && entry?.student === row.id ? (
                  <div className="grading-row-entry">
                    {savedFor && <p role="status">{t("savedFor", { name: savedFor })}</p>}
                    <GradeEntry
                      key={row.id}
                      group={group}
                      subject={subject}
                      student={row.id}
                      name={studentLabel(row.id)}
                      date={day}
                      initialWeight={entry.weight}
                      initialMark={entry.initialMark}
                      initialPeriod={entry.period}
                      nextStudent={next ? studentLabel(next) : undefined}
                      onClose={closeEntry}
                      onSaved={(advance, weight, range) => {
                        if (!advance || !next) {
                          toast.success(t("savedFor", { name: studentLabel(row.id) }));
                          closeEntry();
                          return;
                        }
                        setSavedFor(studentLabel(row.id));
                        setEntry({ student: next, weight, period: range });
                      }}
                    />
                  </div>
                ) : null
              }
              columns={[
                {
                  key: "student",
                  label: t("rosterCount", { count: rows.length }),
                  render: (row) => (
                    <div className="grading-student">
                      <span className="grading-identity">
                        <strong>{model.studentName(row.id)}</strong>
                        {model.handle(row.id) != null && (
                          <small>{String(model.handle(row.id))}</small>
                        )}
                      </span>
                    </div>
                  ),
                },
                ...(averages.size
                  ? [
                      {
                        key: "average",
                        label: t("weightedAverage"),
                        numeric: true,
                        render: ({ id }: { id: string }) => {
                          const periods = averages.get(id);
                          return periods ? (
                            [...periods.values()].map((grade) => (
                              <PeriodAverage
                                key={grade.id}
                                grade={grade}
                                records={grades}
                                student={studentLabel(id)}
                                disabled={busy}
                                showPeriod={multiplePeriods}
                              />
                            ))
                          ) : (
                            <small title={t("noPublishedMark")}>
                              <span aria-hidden="true">—</span>
                              <span className="sr-only">{t("noPublishedMark")}</span>
                            </small>
                          );
                        },
                      },
                    ]
                  : []),
                ...dates.map((date) => ({
                  key: date,
                  label: dateLabel(date),
                  render: (row: { id: string }) => {
                    const values = model.cells.get([row.id, date].join(":")) ?? [];
                    return (
                      <div className="grading-date-cell" data-empty={!values.length}>
                        {values.map((grade) => {
                          const description = [
                            grade.assessment_title,
                            t("gradeAccessible", {
                              value: label(grade.value, grade.scale_values?.[grade.value]),
                              date: dateLabel(date),
                            }),
                            t("weightValue", { weight: formatWeight(grade.weight) }),
                            t(grade.status),
                          ]
                            .filter(Boolean)
                            .join(", ");
                          return (
                            <GradePreview
                              variant="row"
                              grade={grade}
                              student={studentLabel(row.id)}
                              disabled={busy}
                              key={grade.id}
                              aria-description={[studentLabel(row.id), description].join(", ")}
                              onOpen={() => select(grade.id, { group, subject })}
                              contentClassName="grading-mark"
                            >
                              <span className="grading-score">
                                <strong data-withdrawn={grade.status === "withdrawn" || undefined}>
                                  {grade.value}
                                </strong>
                                <small>
                                  <GradeWeightValue
                                    weight={grade.weight}
                                    unmapped={grade.scale_values?.[grade.value] == null}
                                  />
                                </small>
                              </span>
                              {dates.length <= 2 && grade.assessment_title && (
                                <span className="grading-mark-note">{grade.assessment_title}</span>
                              )}
                              {grade.status !== "published" && (
                                <Badge kind="status" variant="plain">
                                  {t(grade.status)}
                                </Badge>
                              )}
                            </GradePreview>
                          );
                        })}
                      </div>
                    );
                  },
                })),
                ...(rows.some(eligible)
                  ? [
                      {
                        key: "add",
                        label: t("newGrade"),
                        render: (row: { id: string }) =>
                          eligible(row.id) ? (
                            <NavigationButton
                              disabled={busy}
                              data-student={row.id}
                              aria-label={t("newGradeOnDate", {
                                name: studentLabel(row.id),
                                date: dateLabel(day),
                              })}
                              title={t("newGradeForStudent", { name: studentLabel(row.id) })}
                              onKeyDown={(event) => {
                                if (
                                  event.altKey ||
                                  event.ctrlKey ||
                                  event.metaKey ||
                                  event.nativeEvent.isComposing
                                )
                                  return;
                                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                  const buttons = book.current?.querySelectorAll<HTMLButtonElement>(
                                    "button[data-student]:enabled",
                                  );
                                  if (!buttons) return;
                                  const current = Array.from(buttons).indexOf(event.currentTarget);
                                  const target =
                                    buttons[current + (event.key === "ArrowDown" ? 1 : -1)];
                                  if (target) {
                                    event.preventDefault();
                                    target.focus();
                                  }
                                } else if (/^[1-5]$/.test(event.key)) {
                                  event.preventDefault();
                                  openEntry(row.id, event.key);
                                }
                              }}
                              onClick={() => openEntry(row.id)}
                            >
                              <Plus size={17} aria-hidden="true" />
                            </NavigationButton>
                          ) : null,
                      },
                    ]
                  : []),
              ]}
            />
          </section>
          {!!model.courseGrades.length && !visible.length && (
            <p role="status">{t("noGradesForFilter")}</p>
          )}
          {visible.some((g) => g.scale_values?.[g.value] == null) && (
            <small>
              <ValueText icon={<GradeWeightIcon unmapped />}>{t("unmappedLegend")}</ValueText>
            </small>
          )}
        </>
      )}
    </Panel>
  );
}
