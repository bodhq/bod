import type { RoleRead, UserCreate, UserRead } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import { zUserCreate } from "@bod/api-client/zod.gen";

export const importColumnKeys = [
  "import.column.student",
  "import.column.studentFirst",
  "import.column.studentLast",
  "import.column.class",
  "import.column.parent",
  "import.column.parentFirst",
  "import.column.parentLast",
  "import.column.email",
  "import.column.phone",
] as const;
export const importExample =
  "zak.novak\tJan\tNovák\t1.A\trodic.novakova\tEva\tNováková\teva@example.cz\nzak.novakova\tAnna\tNováková\t2.A\trodic.novakova\tEva\tNováková\teva@example.cz";

export type ImportIssueCode =
  | "columns"
  | "invalidAccount"
  | "missingName"
  | "conflictingAccount"
  | "inactiveAccount"
  | "wrongRole"
  | "unknownRole"
  | "conflictingClass"
  | "ambiguousClass"
  | "invalidClass"
  | "enrollmentConflict"
  | "missingYear"
  | "rowLimit";
export type ImportIssue = { line: number; code: ImportIssueCode; value: string };
export type ImportAccount = {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: "student" | "parent";
  existing?: UserRead;
};
export type ImportLine = { line: number; student: string; classroom: string; parent: string };
export type ImportSnapshot = {
  users: UserRead[];
  classes: Row[];
  enrollments: Row[];
  links: Row[];
  years: Row[];
  roles: RoleRead[] | null;
};
export type ImportYear = { id: string; start: string; end: string; label: string };
export type ImportPlan = ReturnType<typeof planStudentImport>;

const normalized = (value: string) => value.trim().normalize("NFC").toLowerCase();
const classKey = normalized;
export const accountBody = (account: ImportAccount): UserCreate => ({
  username: account.username,
  first_name: account.first_name || null,
  last_name: account.last_name || null,
  email: account.email || null,
  phone: account.phone || null,
  role_codes: [account.role],
});

export function planStudentImport(
  text: string,
  snapshot: ImportSnapshot,
  year: ImportYear,
  headers: string[][],
) {
  const issues: ImportIssue[] = [];
  const accounts = new Map<string, ImportAccount>();
  const classrooms = new Map<string, { name: string; existing?: Row }>();
  const lines: ImportLine[] = [];
  const studentClasses = new Map<string, string>();
  const users = new Map(snapshot.users.map((user) => [normalized(user.username), user]));
  const addIssue = (line: number, code: ImportIssueCode, value = "") =>
    issues.push({ line, code, value });
  const currentYear = snapshot.years.find((row) => row.id === year.id);
  if (!currentYear || currentYear.starts_on !== year.start || currentYear.ends_on !== year.end)
    addIssue(0, "missingYear");
  function collectAccount(line: number, account: ImportAccount) {
    const previous = accounts.get(account.username);
    if (previous) {
      if (previous.role !== account.role) addIssue(line, "conflictingAccount", account.username);
      for (const key of ["first_name", "last_name", "email", "phone"] as const) {
        if (previous[key] && account[key] && normalized(previous[key]) !== normalized(account[key]))
          addIssue(line, "conflictingAccount", account.username);
        if (!previous[key]) previous[key] = account[key];
      }
    } else accounts.set(account.username, account);
  }
  let dataRows = 0;
  for (const [index, raw] of text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    if (!raw.trim()) continue;
    const columns = raw.split("\t").map((value) => value.trim());
    if (
      !lines.length &&
      headers.some(
        (header) =>
          columns.length === header.length &&
          columns.every((value, i) => normalized(value) === normalized(header[i] ?? "")),
      )
    )
      continue;
    dataRows += 1;
    if (dataRows > 100) {
      addIssue(0, "rowLimit");
      break;
    }
    const [
      student = "",
      firstName = "",
      lastName = "",
      classroom = "",
      parent = "",
      parentFirst = "",
      parentLast = "",
      email = "",
      phone = "",
    ] = columns;
    const line = index + 1;
    if (columns.length < 4 || columns.length > 9 || (!parent && columns.slice(5).some(Boolean))) {
      addIssue(line, "columns");
      continue;
    }
    if (!classroom || classroom.length > 30) {
      addIssue(line, "invalidClass", classroom);
      continue;
    }
    const studentId = normalized(student),
      parentId = normalized(parent),
      roomKey = classKey(classroom);
    if (!studentId) {
      addIssue(line, "invalidAccount");
      continue;
    }
    if (studentClasses.has(studentId) && studentClasses.get(studentId) !== roomKey)
      addIssue(line, "conflictingClass", studentId);
    studentClasses.set(studentId, roomKey);
    collectAccount(line, {
      username: studentId,
      first_name: firstName,
      last_name: lastName,
      email: "",
      phone: "",
      role: "student",
    });
    if (parentId)
      collectAccount(line, {
        username: parentId,
        first_name: parentFirst,
        last_name: parentLast,
        email,
        phone,
        role: "parent",
      });
    if (!classrooms.has(roomKey)) {
      const existing = snapshot.classes.filter(
        (row) => row.school_year_id === year.id && classKey(String(row.name)) === roomKey,
      );
      if (existing.length > 1) addIssue(line, "ambiguousClass", classroom);
      classrooms.set(roomKey, { name: classroom, existing: existing[0] });
    }
    lines.push({ line, student: studentId, classroom: roomKey, parent: parentId });
  }
  if (!lines.length || lines.length > 100) addIssue(0, "rowLimit");
  for (const account of accounts.values()) {
    const line =
      lines.find((row) => row.student === account.username || row.parent === account.username)
        ?.line ?? 0;
    if (!zUserCreate.safeParse(accountBody(account)).success)
      addIssue(line, "invalidAccount", account.username);
    account.existing = users.get(account.username);
    if (!account.existing) {
      if (!account.first_name || !account.last_name)
        addIssue(line, "missingName", account.username);
      continue;
    }
    if (!account.existing.is_active) addIssue(line, "inactiveAccount", account.username);
    const roleCodes = account.existing.roles ?? [];
    const matchingRole = roleCodes.some(
      (code) =>
        code === account.role ||
        snapshot.roles?.some(
          (role) => role.code === code && role.school_role_code === account.role,
        ),
    );
    if (!matchingRole)
      addIssue(
        line,
        !snapshot.roles &&
          roleCodes.some((code) => !["admin", "student", "parent", "teacher"].includes(code))
          ? "unknownRole"
          : "wrongRole",
        account.username,
      );
    // identifikator je vyhradni klic; existujici osobni udaje se automaticky neprepisuji
    for (const key of ["first_name", "last_name", "email", "phone"] as const) {
      const existing = account.existing[key];
      if (existing && account[key] && normalized(existing) !== normalized(account[key]))
        addIssue(line, "conflictingAccount", account.username);
    }
  }
  const enrollments: { student: string; classroom: string }[] = [];
  const links: { student: string; parent: string }[] = [];
  for (const [student, classroom] of studentClasses) {
    const user = accounts.get(student)?.existing;
    const target = classrooms.get(classroom)?.existing;
    const overlapping = user
      ? snapshot.enrollments.filter(
          (row) =>
            row.student_id === user.id &&
            String(row.valid_from) < year.end &&
            (!row.valid_to || String(row.valid_to) > year.start),
        )
      : [];
    const covered =
      target &&
      overlapping.some(
        (row) =>
          row.class_id === target.id &&
          String(row.valid_from) <= year.start &&
          (!row.valid_to || String(row.valid_to) >= year.end),
      );
    if (overlapping.some((row) => row.class_id !== target?.id) || (overlapping.length && !covered))
      addIssue(
        lines.find((row) => row.student === student)?.line ?? 0,
        "enrollmentConflict",
        student,
      );
    else if (!covered) enrollments.push({ student, classroom });
  }
  const pairs = new Set<string>();
  for (const line of lines) {
    if (!line.parent) continue;
    const key = `${line.student}:${line.parent}`;
    if (pairs.has(key)) continue;
    pairs.add(key);
    const student = accounts.get(line.student)?.existing,
      parent = accounts.get(line.parent)?.existing;
    if (
      !student ||
      !parent ||
      !snapshot.links.some((link) => link.student_id === student.id && link.parent_id === parent.id)
    )
      links.push({ student: line.student, parent: line.parent });
  }
  const newAccounts = [...accounts.values()].filter((account) => !account.existing);
  const newClasses = [...classrooms.entries()]
    .filter(([, classroom]) => !classroom.existing)
    .map(([key, classroom]) => ({ key, name: classroom.name }));
  const counts = {
    accounts: newAccounts.length,
    classes: newClasses.length,
    enrollments: enrollments.length,
    links: links.length,
  };
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const signature = JSON.stringify({
    year,
    newAccounts,
    newClasses,
    enrollments,
    links,
    identities: [...accounts.values()].map((account) => [account.username, account.existing?.id]),
    classes: [...classrooms].map(([key, item]) => [key, item.existing?.id]),
  });
  return {
    lines: lines.map((line) => ({
      ...line,
      newEnrollment: enrollments.some(
        (entry) => entry.student === line.student && entry.classroom === line.classroom,
      ),
      newLink: links.some(
        (entry) => entry.student === line.student && entry.parent === line.parent,
      ),
    })),
    counts,
    accounts,
    classrooms,
    newAccounts,
    newClasses,
    enrollments,
    links,
    issues: [
      ...new Map(
        issues.map((issue) => [`${issue.line}:${issue.code}:${issue.value}`, issue]),
      ).values(),
    ],
    total,
    signature,
  };
}
