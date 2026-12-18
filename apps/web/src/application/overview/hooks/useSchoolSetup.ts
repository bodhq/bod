import { personIdFor, recordQueries, today, usePermissions, useRecordCatalog } from "@bod/core";
import { useQueries, useQuery } from "@tanstack/react-query";

type SetupStep = {
  id: "year" | "teachers" | "students" | "classes" | "subjects" | "groups" | "rooms" | "timetable";
  permission: string;
  done: boolean;
  href: string;
  count?: unknown;
};

const collections = [
  "school_years",
  "classes",
  "class_enrollments",
  "subjects",
  "teaching_groups",
  "rooms",
  "teaching_plans",
  "timetable_versions",
];

export function useSchoolSetup() {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const allowed = resources.filter(
    (resource) => collections.includes(resource.id) && can(resource.permission),
  );
  const queries = useQueries({ queries: allowed.map((resource) => recordQueries.all(resource)) });
  const accounts = useQuery({ ...recordQueries.directory(), enabled: can("users.manage") });
  const rows = (id: string) =>
    queries[allowed.findIndex((resource) => resource.id === id)]?.data ?? [];
  const day = today();
  const years = [...rows("school_years")].sort((a, b) =>
    String(b.starts_on).localeCompare(String(a.starts_on)),
  );
  const year =
    years.find((row) => String(row.starts_on) <= day && day < String(row.ends_on)) ?? years[0];
  const classes = rows("classes").filter((row) => row.school_year_id === year?.id);
  const students = (accounts.data ?? []).filter(
    (user) => user.is_active && user.roles?.includes("student"),
  );
  const teachers = (accounts.data ?? []).filter(
    (user) => user.is_active && user.roles?.includes("teacher"),
  );
  const activeEnrollments = rows("class_enrollments").filter(
    (row) =>
      classes.some((item) => item.id === row.class_id) &&
      String(row.valid_from) < String(year?.ends_on) &&
      (row.valid_to == null || String(row.valid_to) > String(year?.starts_on)),
  );
  const unassigned = students.filter(
    (user) => !activeEnrollments.some((row) => row.student_id === personIdFor(user)),
  ).length;
  const noTeacher = classes.filter((row) => !row.class_teacher_id).length;
  const canCheckAssignments =
    !!year &&
    can("users.manage") &&
    allowed.some((resource) => resource.id === "class_enrollments");
  const plans = rows("teaching_plans").filter((row) => row.school_year_id === year?.id);
  const published = rows("timetable_versions").some(
    (row) => plans.some((plan) => plan.id === row.teaching_plan_id) && row.status === "published",
  );
  const pending =
    queries.some((query) => query.isPending) || (can("users.manage") && accounts.isPending);
  const error =
    queries.find((query) => query.isError)?.error ?? (accounts.isError ? accounts.error : null);
  const definitions: SetupStep[] = (
    [
      {
        id: "year",
        permission: "school.manage",
        done: !!year,
        href: "/app/school?evidence=school_years",
        count: year?.name,
      },
      {
        id: "teachers",
        permission: "users.manage",
        done: teachers.length > 0,
        href: "/app/settings/access?section=accounts&role=teacher",
        count: teachers.length,
      },
      {
        id: "students",
        permission: "users.manage",
        done: students.length > 0,
        href: can("school.manage")
          ? "/app/school?evidence=classes"
          : "/app/settings/access?section=accounts&role=student",
        count: students.length,
      },
      {
        id: "classes",
        permission: "school.manage",
        done:
          classes.length > 0 &&
          noTeacher === 0 &&
          (!canCheckAssignments || (unassigned === 0 && students.length > 0)),
        href: "/app/school?evidence=classes",
        count: classes.length,
      },
      {
        id: "subjects",
        permission: "school.manage",
        done: rows("subjects").length > 0,
        href: "/app/school?evidence=subjects",
        count: rows("subjects").length,
      },
      {
        id: "groups",
        permission: "school.manage",
        done: rows("teaching_groups").some((group) => group.school_year_id === year?.id),
        href: "/app/school?evidence=teaching_groups",
        count: rows("teaching_groups").filter((group) => group.school_year_id === year?.id).length,
      },
      {
        id: "rooms",
        permission: "rooms.manage",
        done: rows("rooms").some((row) => row.is_active),
        href: "/app/rooms",
        count: rows("rooms").filter((row) => row.is_active).length,
      },
      {
        id: "timetable",
        permission: "timetable.edit",
        done: published,
        href: "/app/timetable?view=manage",
      },
    ] satisfies SetupStep[]
  ).filter(
    (step) =>
      can(step.permission) &&
      (step.id !== "rooms" || allowed.some((resource) => resource.id === "rooms")) &&
      (step.id !== "timetable" || allowed.some((resource) => resource.id === "teaching_plans")),
  );
  return {
    steps: definitions,
    year,
    pending,
    error,
    unassigned,
    noTeacher,
    canCheckAssignments,
    retry: () => {
      if (can("users.manage")) void accounts.refetch();
      for (const query of queries) void query.refetch();
    },
  };
}
