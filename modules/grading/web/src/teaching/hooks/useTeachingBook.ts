import type { GradeRead } from "@bod/api-client";

import {
  addDays,
  isSchoolDate,
  type Row,
  searchText,
  today,
  useQueryValue,
  useRecordOptions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";

import { lastPeriodDay } from "../../assessments/period";
import { useGradeIdentities, useGradeRoster } from "../../gradebook/hooks/useGradebook";
import { type Course, courseKey } from "../components/CoursePicker";
import { useTeachingContext } from "./useTeachingContext";

export type GradePeriod = { from: string; to: string };

export function useTeachingBook(
  grades: GradeRead[],
  search: string,
  setSearch: (value: string) => void,
) {
  const { t } = useTranslation("grading");
  const [group, setGroup] = useQueryValue("group");
  const [subject, setSubject] = useQueryValue("subject");
  const [student, setStudent] = useQueryValue("student");
  const [view, setView] = useQueryValue("view", "all");
  const [dateParam, setEntryDay] = useQueryValue("entryDay", today());
  const day = isSchoolDate(dateParam) ? dateParam : today();
  const context = useTeachingContext(day);
  const teacher = context.teacher && context.choices.allowed;
  const groups = useRecordOptions("teaching_groups");
  const subjects = useRecordOptions("subjects");
  const years = useRecordOptions("school_years");
  const users = useReferenceNames(["users"]).users;
  const available = new Map<string, Course>();
  const choices = teacher ? (context.choices.data ?? []) : [];
  for (const course of choices) available.set(courseKey(course), course);
  for (const grade of grades) {
    const key = [grade.group_id, grade.subject_id].join(":");
    if (!available.has(key))
      available.set(key, {
        group_id: grade.group_id,
        subject_id: grade.subject_id,
        group_name: grade.group_name ?? context.groups[grade.group_id] ?? t("unknownGroup"),
        subject_name:
          grade.subject_name ?? context.subjects[grade.subject_id] ?? t("unknownSubject"),
      });
  }
  const courses = [...available.values()];
  const groupIds = [
    ...new Set([...courses.map((c) => c.group_id), ...groups.rows.map((g) => String(g.id))]),
  ];
  const selectedGroup = group || groupIds[0] || "";
  const matched = courses.filter((c) => c.group_id === selectedGroup);
  const subjectIds = [
    ...new Set([...matched.map((c) => c.subject_id), ...subjects.rows.map((s) => String(s.id))]),
  ];
  const selectedSubject = subject || subjectIds[0] || "";
  const choice = choices.find(
    (c) => c.group_id === selectedGroup && c.subject_id === selectedSubject,
  );
  const courseGrades = grades.filter(
    (g) => g.group_id === selectedGroup && g.subject_id === selectedSubject,
  );
  const visible = courseGrades.filter(
    (g) =>
      (view === "all" || g.status === (view === "current" ? "published" : view)) &&
      (!student || g.student_id === student),
  );
  const dates = [...new Set(visible.map((g) => g.graded_on))].sort((a, b) => b.localeCompare(a));
  const roster = useGradeRoster(teacher ? "" : selectedGroup, groups.rows, day, dates);
  const students = teacher ? (choice?.students.map((s) => s.id) ?? []) : roster.students;
  const ids = [...new Set([...students, ...visible.map((g) => g.student_id)])].filter(
    (id) => !student || id === student,
  );
  const studentNames = new Map(courseGrades.map((g) => [g.student_id, g.student_name]));
  for (const row of choice?.students ?? []) studentNames.set(row.id, row.name);
  const studentName = (id: string) => users?.[id] ?? studentNames.get(id) ?? t("unknownPerson");
  const identities = useGradeIdentities(ids, studentName);
  const term = searchText(search);
  const filtered = ids.filter(
    (id) =>
      !term ||
      searchText([studentName(id), identities.byStudent.get(id)?.username].join(" ")).includes(
        term,
      ),
  );
  const surname = (id: string) =>
    String(identities.byStudent.get(id)?.last_name ?? studentName(id).split(" ").at(-1));
  const rows = filtered.sort(
    (a, b) =>
      surname(a).localeCompare(surname(b), "cs") ||
      studentName(a).localeCompare(studentName(b), "cs") ||
      a.localeCompare(b),
  );
  const yearId = groups.rows.find((row) => row.id === selectedGroup)?.school_year_id;
  const year = years.rows.find((row) => row.id === yearId);
  const period = gradePeriod(courseGrades, day, year);
  const cells = new Map<string, GradeRead[]>();
  for (const grade of visible) {
    const key = [grade.student_id, grade.graded_on].join(":");
    const cell = cells.get(key) ?? [];
    cell.push(grade);
    cells.set(key, cell);
  }
  const members = new Set(students);
  // stav dne pocitame i pri skrytych konceptech, stazene znamky se nepocitaji
  const graded = new Set(
    courseGrades
      .filter((grade) => grade.graded_on === day && grade.status !== "withdrawn")
      .map((grade) => grade.student_id),
  );
  const rosterRows = rows.filter((id) => members.has(id));
  const ungraded = rosterRows.filter((id) => !graded.has(id));
  return {
    view,
    setView,
    day,
    setDay: (value: string) =>
      setEntryDay(value, { group: selectedGroup, subject: selectedSubject }),
    search,
    setSearch,
    teacher,
    choices: context.choices,
    courses,
    groupIds,
    subjectIds,
    selectedGroup,
    selectedSubject,
    choice,
    groupName: (id: string) =>
      context.groups[id] ?? courses.find((c) => c.group_id === id)?.group_name ?? t("unknownGroup"),
    subjectName: (id: string) =>
      context.subjects[id] ??
      courses.find((c) => c.subject_id === id)?.subject_name ??
      t("unknownSubject"),
    student,
    clearStudent: () =>
      setStudent("", { sourceAssignment: "", sourceAttempt: "", sourceSubmission: "" }),
    changeCourse: (id: string, subjectId = "") => {
      setSearch("");
      setGroup(id, {
        subject: subjectId,
        student: "",
        grade: "",
        sourceAssignment: "",
        sourceAttempt: "",
        sourceSubmission: "",
      });
    },
    pinCourse: () => setSubject(selectedSubject, { group: selectedGroup }, { replace: true }),
    studentName,
    ...identities,
    rows,
    members,
    rosterSize: rosterRows.length,
    ungraded,
    nextUngraded: (id: string) => {
      const index = rows.indexOf(id);
      if (index < 0) return undefined;
      const pending = (key: string) => members.has(key) && !graded.has(key);
      return rows.slice(index + 1).find(pending) ?? rows.slice(0, index).find(pending);
    },
    dates,
    cells,
    courseGrades,
    visible,
    period,
    ready: teacher ? !!choice : roster.available && !!selectedSubject,
    loading: teacher ? context.choices.isLoading : groups.isLoading || subjects.isLoading,
  };
}

export function gradePeriod(courseGrades: GradeRead[], day: string, year?: Row) {
  const matchingPeriods = new Map<string, GradePeriod>();
  for (const g of courseGrades) {
    if (g.status !== "withdrawn" && g.period_from <= day && day < g.period_to)
      matchingPeriods.set(g.period_from + g.period_to, {
        from: g.period_from,
        to: lastPeriodDay(g),
      });
  }
  return matchingPeriods.size === 1
    ? [...matchingPeriods.values()][0]
    : matchingPeriods.size === 0 &&
        year &&
        String(year.starts_on) <= day &&
        day < String(year.ends_on)
      ? { from: String(year.starts_on), to: addDays(String(year.ends_on), -1) }
      : undefined;
}
