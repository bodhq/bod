import type { UserRead } from "@bod/api-client";

import { personIdFor, rowLabel } from "@bod/core";

import { type GroupContext, groupMembers } from "./membership";

export interface GroupStudent {
  id: string;
  name: string;
  identifier: string;
  active: boolean;
}

type StudentAccount = Pick<UserRead, "id" | "person_id" | "roles" | "is_active"> &
  Partial<UserRead>;

export function studentFromAccount(account: StudentAccount): GroupStudent | undefined {
  if (!account.roles?.includes("student")) return;
  return {
    id: personIdFor(account),
    name: rowLabel(account),
    identifier: account.username ?? "",
    active: account.is_active,
  };
}

export interface StudentRosterRow extends GroupStudent {
  classIds: string[];
  specializationIds: string[];
  groupIds: string[];
  enrollments: { classId: string; specializationId: string }[];
}

export interface StudentRosterFilters {
  search: string;
  classId: string;
  specializationId: string;
  groupId: string;
  enrollment: string;
  status: string;
  selectedOnly: boolean;
}

export function buildStudentRoster(
  students: (GroupStudent | StudentAccount)[],
  context: GroupContext,
  classIds: string[],
): StudentRosterRow[] {
  const memberships = new Map<string, string[]>();
  for (const group of context.groups) {
    for (const member of groupMembers(group.id, context)) {
      const id = String(member.student_id);
      memberships.set(id, [...new Set([...(memberships.get(id) ?? []), String(group.id)])]);
    }
  }
  return students.flatMap((source) => {
    const student = "active" in source ? source : studentFromAccount(source);
    if (!student) return [];
    const enrollments = context.enrollments.filter(
      (row) =>
        row.student_id === student.id &&
        classIds.includes(String(row.class_id)) &&
        String(row.valid_from ?? "0000-01-01") < context.to &&
        context.from < String(row.valid_to ?? "9999-12-31"),
    );
    return {
      ...student,
      classIds: [...new Set(enrollments.map((row) => String(row.class_id)))],
      specializationIds: [
        ...new Set(
          enrollments
            .filter((row) => row.specialization_id)
            .map((row) => String(row.specialization_id)),
        ),
      ],
      groupIds: memberships.get(String(student.id)) ?? [],
      enrollments: enrollments.map((row) => ({
        classId: String(row.class_id),
        specializationId: String(row.specialization_id ?? ""),
      })),
    };
  });
}

export function filterStudentRoster(
  rows: StudentRosterRow[],
  filters: StudentRosterFilters,
  selected: string[],
) {
  const search = filters.search.trim().toLocaleLowerCase("cs");
  return rows.filter(
    (row) =>
      (!search || `${row.name} ${row.identifier}`.toLocaleLowerCase("cs").includes(search)) &&
      ((!filters.classId && !filters.specializationId) ||
        row.enrollments.some(
          (enrollment) =>
            (!filters.classId || enrollment.classId === filters.classId) &&
            (!filters.specializationId ||
              (filters.specializationId === "none"
                ? !enrollment.specializationId
                : enrollment.specializationId === filters.specializationId)),
        ) ||
        (!row.enrollments.length && !filters.classId && filters.specializationId === "none")) &&
      (!filters.groupId ||
        (filters.groupId === "none"
          ? row.groupIds.length === 0
          : row.groupIds.includes(filters.groupId))) &&
      (filters.enrollment !== "enrolled" || row.classIds.length > 0) &&
      (filters.enrollment !== "unassigned" || row.classIds.length === 0) &&
      (filters.status === "all" || row.active === (filters.status === "active")) &&
      (!filters.selectedOnly || selected.includes(row.id)),
  );
}

export function alphabeticalGroupCounts(studentCount: number, groupCount: number) {
  return Array.from(
    { length: groupCount },
    (_, index) =>
      Math.ceil(((index + 1) * studentCount) / groupCount) -
      Math.ceil((index * studentCount) / groupCount),
  );
}
