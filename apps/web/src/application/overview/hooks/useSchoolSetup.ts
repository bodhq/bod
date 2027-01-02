import {
  accountPaths,
  addDays,
  personIdFor,
  recordQueries,
  usePermissions,
  useRecordCatalog,
  useSchoolDay,
} from "@bod/core";
import { useQueries, useQuery } from "@tanstack/react-query";

import { useModuleLink } from "../../hooks/useModuleLink";

type SetupStep = {
  id: "year" | "teachers" | "students" | "classes" | "subjects" | "groups" | "rooms" | "timetable";
  permission: string;
  done: boolean;
  href: string;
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

export function useSchoolSetup(enabled: boolean) {
  const link = useModuleLink();
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const allowed = resources.filter(
    (resource) => enabled && collections.includes(resource.id) && can(resource.permission),
  );
  const queries = useQueries({ queries: allowed.map((resource) => recordQueries.all(resource)) });
  const showAccounts = enabled && can("users.manage");
  const accounts = useQuery({ ...recordQueries.directory(), enabled: showAccounts });
  const rows = (id: string) =>
    queries[allowed.findIndex((resource) => resource.id === id)]?.data ?? [];
  const { day } = useSchoolDay();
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
  const snapshot =
    year && day < String(year.starts_on)
      ? String(year.starts_on)
      : year && day >= String(year.ends_on)
        ? addDays(String(year.ends_on), -1)
        : day;
  const rosters = new Map(classes.map((item) => [String(item.id), new Set<string>()]));
  const members = new Set<string>();
  for (const row of rows("class_enrollments")) {
    const roster = rosters.get(String(row.class_id));
    if (
      !roster ||
      !row.student_id ||
      String(row.valid_from) > snapshot ||
      (row.valid_to != null && snapshot >= String(row.valid_to))
    )
      continue;
    roster.add(String(row.student_id));
    members.add(String(row.student_id));
  }
  const unassigned = students.filter((user) => !members.has(personIdFor(user) ?? "")).length;
  const noTeacher = classes.filter((row) => !row.class_teacher_id).length;
  const has = (id: string) => allowed.some((resource) => resource.id === id);
  const canCheckAssignments = !!year && showAccounts && has("classes") && has("class_enrollments");
  const plans = rows("teaching_plans").filter((row) => row.school_year_id === year?.id);
  const published = rows("timetable_versions").some(
    (row) => plans.some((plan) => plan.id === row.teaching_plan_id) && row.status === "published",
  );
  const pending = queries.some((query) => query.isPending) || (showAccounts && accounts.isPending);
  const error =
    queries.find((query) => query.isError)?.error ??
    (showAccounts && accounts.isError ? accounts.error : null);
  const definitions: SetupStep[] = (
    [
      {
        id: "year",
        permission: "school.manage",
        done: !!year,
        href: link("school", "evidence=school_years"),
      },
      {
        id: "teachers",
        permission: "users.manage",
        done: teachers.length > 0,
        href: `${accountPaths.access}?section=accounts&role=teacher`,
      },
      {
        id: "students",
        permission: "users.manage",
        done: students.length > 0,
        href: can("school.manage")
          ? link("school", "evidence=classes")
          : `${accountPaths.access}?section=accounts&role=student`,
      },
      {
        id: "classes",
        permission: "school.manage",
        done:
          classes.length > 0 &&
          noTeacher === 0 &&
          (!canCheckAssignments || (unassigned === 0 && students.length > 0)),
        href: link("school", "evidence=classes"),
      },
      {
        id: "subjects",
        permission: "school.manage",
        done: rows("subjects").length > 0,
        href: link("school", "evidence=subjects"),
      },
      {
        id: "groups",
        permission: "school.manage",
        done: rows("teaching_groups").some((group) => group.school_year_id === year?.id),
        href: link("school", "evidence=teaching_groups"),
      },
      {
        id: "rooms",
        permission: "rooms.manage",
        done: rows("rooms").some((row) => row.is_active),
        href: link("rooms"),
      },
      {
        id: "timetable",
        permission: "timetable.edit",
        done: published,
        href: link("timetable", "view=manage"),
      },
    ] satisfies SetupStep[]
  ).filter(
    (step) =>
      enabled &&
      can(step.permission) &&
      (step.id !== "rooms" || allowed.some((resource) => resource.id === "rooms")) &&
      (step.id !== "timetable" || allowed.some((resource) => resource.id === "teaching_plans")),
  );
  return {
    steps: definitions,
    needsFirstYear: has("school_years") && !pending && !error && !year,
    sizes: has("class_enrollments")
      ? classes
          .map((item) => ({
            id: String(item.id),
            name: String(item.name),
            size: rosters.get(String(item.id))?.size ?? 0,
          }))
          .sort(
            (a, b) => b.size - a.size || a.name.localeCompare(b.name, undefined, { numeric: true }),
          )
      : [],
    snapshot,
    counts: {
      enrolled: year && has("classes") && has("class_enrollments") ? members.size : undefined,
      classes: year && has("classes") ? classes.length : undefined,
      teachers: showAccounts ? teachers.length : undefined,
      rooms: has("rooms") ? rows("rooms").filter((room) => room.is_active).length : undefined,
    },
    year,
    pending,
    error,
    unassigned,
    noTeacher,
    canCheckAssignments,
    retry: () => {
      if (showAccounts) void accounts.refetch();
      for (const query of queries) void query.refetch();
    },
  };
}
