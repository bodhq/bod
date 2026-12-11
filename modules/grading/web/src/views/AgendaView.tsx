import type { GradeRead } from "@bod/api-client";

import {
  AsyncContent,
  addDays,
  Button,
  ChoiceGroup,
  DataTable,
  DatePicker,
  DateRangePicker,
  DateText,
  dateLabel,
  EmptyState,
  ModuleLayout,
  NavigationButton,
  Panel,
  PanelHeader,
  queryContent,
  Select,
  SelectionButton,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useRecordOptions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { ChildPicker, groupMembers, useChildren } from "@bod/school";
import { Plus } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";

import "../styles.css";
import { useGradebook } from "../useGradebook";
import { GradeDetail } from "./GradeDetail";
import { GradeEntry } from "./GradeEntry";
import { GradeForm } from "./GradeForms";

export function AgendaView({ navigation }: { navigation?: ReactNode }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const user = useAuthUser();
  const { parent, children } = useChildren();
  const references = useReferenceNames(["users", "subjects", "teaching_groups"]);
  const { query, group, setGroup, subject, setSubject } = useGradebook();
  const [selected, select] = useQueryValue("grade");
  const [view, setView] = useQueryValue(
    "view",
    can("grading.write") || can("grading.manage") ? "all" : "current",
  );
  const [create, setCreate] = useState(false);
  const [entryDate, setEntryDate] = useState(today());
  const [entry, setEntry] = useState<{ student: string; date: string } | null>(null);
  const [newStudent, setNewStudent] = useState("");
  const [student, setStudent] = useQueryValue("student");
  const [dateFrom, setDateFrom] = useQueryValue("from");
  const [dateTo] = useQueryValue("to");
  const activeStudent = parent
    ? (children.data?.find((child) => child.student_id === student)?.student_id ??
      children.data?.[0]?.student_id ??
      "")
    : student;
  const teacher = can("grading.write") || can("grading.manage");
  const grades = [...(query.data ?? [])].sort(
    (a, b) => b.graded_on.localeCompare(a.graded_on) || b.created_at.localeCompare(a.created_at),
  );
  const groups = useRecordOptions("teaching_groups");
  const subjects = useRecordOptions("subjects");
  const accounts = useRecordOptions("users");
  const memberships = useRecordOptions("teaching_group_memberships");
  const enrollments = useRecordOptions("class_enrollments");
  const names = {
    users: {
      ...Object.fromEntries(
        grades.flatMap((grade) => [
          ...(grade.student_name ? [[grade.student_id, grade.student_name]] : []),
          ...(grade.teacher_name ? [[grade.created_by, grade.teacher_name]] : []),
        ]),
      ),
      ...references.users,
    },
    teaching_groups: {
      ...Object.fromEntries(
        grades
          .filter((grade) => grade.group_name)
          .map((grade) => [grade.group_id, grade.group_name as string]),
      ),
      ...references.teaching_groups,
    },
    subjects: {
      ...Object.fromEntries(
        grades
          .filter((grade) => grade.subject_name)
          .map((grade) => [grade.subject_id, grade.subject_name as string]),
      ),
      ...references.subjects,
    },
  };
  const groupIds = [
    ...new Set([
      ...grades.map((grade) => grade.group_id),
      ...groups.rows.map((row) => String(row.id)),
    ]),
  ];
  const selectedGroup = group || groupIds[0] || "";
  const inGroup = grades.filter(
    (grade) =>
      (teacher
        ? grade.group_id === selectedGroup &&
          (view === "all" || grade.status === (view === "current" ? "published" : view))
        : grade.status === (view === "withdrawn" ? "withdrawn" : "published")) &&
      (!parent || grade.student_id === activeStudent) &&
      (teacher || !dateFrom || grade.graded_on >= dateFrom) &&
      (teacher || !dateTo || grade.graded_on <= dateTo),
  );
  const availableSubjects = [...new Set(inGroup.map((grade) => grade.subject_id))];
  const activeSubject =
    subject || (teacher ? (availableSubjects[0] ?? String(subjects.rows[0]?.id ?? "")) : "");
  const visible = inGroup.filter(
    (grade) =>
      (!activeSubject || grade.subject_id === activeSubject) &&
      (!activeStudent || grade.student_id === activeStudent),
  );
  const subjectIds =
    teacher && activeSubject
      ? [activeSubject]
      : [...new Set(visible.map((grade) => grade.subject_id))];
  const roster = teacher
    ? groupMembers(selectedGroup, {
        groups: groups.rows,
        memberships: memberships.rows,
        enrollments: enrollments.rows,
        from: today(),
        to: addDays(today(), 1),
        membershipAvailable: memberships.isSuccess && enrollments.isSuccess,
      })
    : [];
  const rosterIds = [
    ...new Set([
      ...roster.map((row) => String(row.student_id)),
      ...visible.map((grade) => grade.student_id),
    ]),
  ];
  const dates = [
    ...new Set([...visible.map((grade) => grade.graded_on), ...(entryDate ? [entryDate] : [])]),
  ].sort();
  const selectedGrade = visible.find((grade) => grade.id === selected);
  const studentName = (id: string) =>
    names.users?.[id] ??
    children.data?.find((child) => child.student_id === id)?.name ??
    (id === user?.id ? (user.display_name ?? user.username) : t("unknownPerson"));
  const sortedRosterIds = [...rosterIds].sort((a, b) => {
    const accountA = accounts.rows.find((row) => row.id === a);
    const accountB = accounts.rows.find((row) => row.id === b);
    return (
      String(accountA?.last_name ?? studentName(a)).localeCompare(
        String(accountB?.last_name ?? studentName(b)),
        "cs",
      ) ||
      studentName(a).localeCompare(studentName(b), "cs") ||
      a.localeCompare(b)
    );
  });
  function identity(id: string) {
    const name = studentName(id);
    const duplicate = rosterIds.filter((other) => studentName(other) === name).length > 1;
    const account = accounts.rows.find((row) => row.id === id);
    return (
      <span className="ui-stack">
        <strong>{name}</strong>
        {duplicate && account?.username != null && <small>{String(account.username)}</small>}
      </span>
    );
  }
  function gradeValues(values: GradeRead[]) {
    if (!values.length) return null;
    return (
      <div className="grading-values">
        {values.map((grade) => (
          <SelectionButton
            key={grade.id}
            selected={selected === grade.id}
            disabled={!!entry}
            onClick={() => select(grade.id)}
            aria-label={t("gradeAccessible", {
              value: grade.value,
              date: dateLabel(grade.graded_on),
            })}
            contentClassName="grading-mark"
          >
            <strong>{grade.value}</strong>
            <small>
              <DateText value={grade.graded_on} />
            </small>
            {grade.status !== "published" && <small>{t(grade.status)}</small>}
          </SelectionButton>
        ))}
      </div>
    );
  }
  return (
    <ModuleLayout
      title={t("pageTitle")}
      navigation={navigation}
      contentKey={create ? "new" : selected}
    >
      {create ? (
        <GradeForm
          initialGroup={selectedGroup}
          initialSubject={activeSubject}
          initialStudent={newStudent}
          onClose={() => setCreate(false)}
        />
      ) : selectedGrade ? (
        <GradeDetail
          key={selectedGrade.id}
          grade={selectedGrade}
          identity={{
            student: studentName(selectedGrade.student_id),
            subject: names.subjects?.[selectedGrade.subject_id] ?? t("unknownSubject"),
            group: names.teaching_groups?.[selectedGrade.group_id] ?? t("unknownGroup"),
            teacher: names.users?.[selectedGrade.created_by],
          }}
          onClose={() => select("")}
        />
      ) : (
        <>
          <Panel>
            <PanelHeader
              title={teacher ? t("gradebook") : t("myGrades")}
              description={teacher ? t("gradebookHint") : t("myGradesHint")}
              actions={
                can("grading.write") && (
                  <Button
                    disabled={!!entry}
                    onClick={() => {
                      setNewStudent("");
                      setCreate(true);
                    }}
                  >
                    {t("newGrade")}
                  </Button>
                )
              }
            />
            <div className="ui-stack">
              <ChoiceGroup
                label={t("status")}
                stretch={false}
                disabled={!!entry}
                value={view}
                onChange={(value) => setView(value, { grade: "" })}
                options={[
                  { value: "current", label: t("currentGrades") },
                  { value: "withdrawn", label: t("withdrawnGrades") },
                  ...(teacher
                    ? [
                        { value: "draft", label: t("draft") },
                        { value: "all", label: t("allGrades") },
                      ]
                    : []),
                ]}
              />
              <div className="ui-form-grid" data-layout="filters">
                {!teacher && parent && (
                  <ChildPicker
                    value={activeStudent}
                    onChange={(value) => setStudent(value, { grade: "" })}
                    query={children}
                  />
                )}
                {teacher && (
                  <Select
                    disabled={!!entry}
                    label={t("group")}
                    value={selectedGroup}
                    onValueChange={(value) => setGroup(value, { grade: "" })}
                    searchable
                  >
                    <option value="">{t("chooseGroup")}</option>
                    {groupIds.map((id) => (
                      <option key={id} value={id}>
                        {names.teaching_groups?.[id] ?? t("unknownGroup")}
                      </option>
                    ))}
                  </Select>
                )}
                <Select
                  disabled={!!entry}
                  label={t("subject")}
                  value={activeSubject}
                  onValueChange={(value) => setSubject(value, { grade: "" })}
                >
                  {!teacher && <option value="">{t("allSubjects")}</option>}
                  {subjects.rows.length
                    ? subjects.rows.map((row) => (
                        <option key={String(row.id)} value={String(row.id)}>
                          {names.subjects?.[String(row.id)] ?? String(row.name ?? row.code)}
                        </option>
                      ))
                    : [...new Set(grades.map((grade) => grade.subject_id))].map((id) => (
                        <option key={id} value={id}>
                          {names.subjects?.[id] ?? t("unknownSubject")}
                        </option>
                      ))}
                </Select>
                {!teacher && (
                  <DateRangePicker
                    disabled={!!entry}
                    label={t("dateFilter")}
                    value={{ from: dateFrom, to: dateTo }}
                    onChange={({ from, to }) => setDateFrom(from, { to, grade: "" })}
                  />
                )}
              </div>
            </div>
            {!teacher && (dateFrom || dateTo) && (
              <div className="page-actions">
                <Button
                  disabled={!!entry}
                  variant="secondary"
                  onClick={() => setDateFrom("", { to: "", grade: "" })}
                >
                  {t("clearPeriod")}
                </Button>
              </div>
            )}
          </Panel>
          <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
            {(state) =>
              state.status === "loading" ? (
                <Panel>
                  <DataTable<{ id: string }>
                    label={t("gradebook")}
                    rows={[]}
                    getKey={(row) => row.id}
                    columns={[
                      { key: "student", label: t("student"), render: () => null },
                      { key: "grades", label: t("pageTitle"), render: () => null },
                    ]}
                    pending
                  />
                </Panel>
              ) : visible.length === 0 && (!teacher || rosterIds.length === 0) ? (
                <Panel>
                  <EmptyState
                    title={t("empty")}
                    description={teacher ? t("emptyBookHint") : t("noPublishedGrades")}
                  />
                </Panel>
              ) : teacher ? (
                <Panel>
                  <PanelHeader
                    title={names.teaching_groups?.[selectedGroup] ?? t("gradebook")}
                    description={t("dateColumnsHint")}
                    actions={
                      can("grading.write") && (
                        <DatePicker
                          disabled={!!entry}
                          label={t("entryDate")}
                          value={entryDate}
                          onChange={setEntryDate}
                        />
                      )
                    }
                  />
                  <section
                    className="grading-book"
                    aria-label={t("gradebook")}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: posuvna tabulka musi jit ovladat klavesnici
                    tabIndex={0}
                    style={{ "--grading-columns": dates.length } as CSSProperties}
                  >
                    <DataTable
                      label={t("gradebook")}
                      rows={sortedRosterIds.map((id) => ({ id }))}
                      getKey={(row) => row.id}
                      columns={[
                        { key: "student", label: t("student"), render: (row) => identity(row.id) },
                        ...dates.map((date) => ({
                          key: date,
                          label: dateLabel(date),
                          render: (row: { id: string }) => {
                            const editing = entry?.student === row.id && entry.date === date;
                            return (
                              <div
                                className="ui-stack grading-date-cell"
                                data-entry-date={date === entryDate}
                                data-empty={
                                  !visible.some(
                                    (grade) =>
                                      grade.student_id === row.id && grade.graded_on === date,
                                  )
                                }
                              >
                                {gradeValues(
                                  visible.filter(
                                    (grade) =>
                                      grade.student_id === row.id && grade.graded_on === date,
                                  ),
                                )}
                                {editing ? (
                                  <GradeEntry
                                    key={`${selectedGroup}:${activeSubject}:${row.id}:${date}`}
                                    group={selectedGroup}
                                    subject={activeSubject}
                                    student={row.id}
                                    date={date}
                                    onClose={() => setEntry(null)}
                                  />
                                ) : (
                                  can("grading.write") && (
                                    <div className="page-actions">
                                      <NavigationButton
                                        disabled={!!entry}
                                        aria-label={t("newGradeOnDate", {
                                          name: studentName(row.id),
                                          date: dateLabel(date),
                                        })}
                                        onClick={() => {
                                          setView("all", { grade: "" });
                                          setEntry({ student: row.id, date });
                                        }}
                                      >
                                        <Plus />
                                      </NavigationButton>
                                    </div>
                                  )
                                )}
                              </div>
                            );
                          },
                        })),
                      ]}
                    />
                  </section>
                </Panel>
              ) : (
                <Panel>
                  <DataTable
                    label={t("myGrades")}
                    rows={subjectIds.map((id) => ({ id }))}
                    getKey={(row) => row.id}
                    columns={[
                      {
                        key: "subject",
                        label: t("subject"),
                        render: (row) => (
                          <strong>{names.subjects?.[row.id] ?? t("unknownSubject")}</strong>
                        ),
                      },
                      {
                        key: "grades",
                        label: t("pageTitle"),
                        render: (row) =>
                          gradeValues(visible.filter((grade) => grade.subject_id === row.id)),
                      },
                    ]}
                  />
                </Panel>
              )
            }
          </AsyncContent>
        </>
      )}
    </ModuleLayout>
  );
}
