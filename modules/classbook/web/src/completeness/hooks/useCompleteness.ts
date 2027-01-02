import type { CompletenessIssue } from "@bod/api-client";

import {
  completenessApiV1ClassbookCompletenessGet,
  completenessChoicesApiV1ClassbookCompletenessChoicesGet,
} from "@bod/api-client/sdk.gen";
import { zCompletenessChoicesApiV1ClassbookCompletenessChoicesGetQuery as completenessChoicesQuery } from "@bod/api-client/zod.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  monday,
  schoolDay,
  today,
  useQueryValue,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQuery } from "@tanstack/react-query";

import { attendancePeriodError } from "../../attendance/attendance";

export type Period = { from: string; to: string };

export function completenessQuery(classId: string, period: Period, offset = 0, limit = 500) {
  return queryOptions({
    queryKey: [
      ...workspaceKey,
      "classbook-completeness",
      classId,
      period.from,
      period.to,
      offset,
      limit,
    ],
    queryFn: async ({ signal }) =>
      apiData(
        await completenessApiV1ClassbookCompletenessGet({
          client: apiClient,
          signal,
          query: {
            class_id: classId,
            date_from: period.from,
            date_to: addDays(period.to, 1),
            offset,
            limit,
          },
        }),
      ),
  });
}

export function useClassChoices(enabled = true) {
  return useQuery({
    queryKey: [...workspaceKey, "classbook-completeness-choices"],
    enabled,
    gcTime: 0,
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) =>
          apiData(
            await completenessChoicesApiV1ClassbookCompletenessChoicesGet({
              client: apiClient,
              signal,
              query: { offset, limit },
            }),
          ),
        signal,
        { pageSize: maxPageSize(completenessChoicesQuery) },
      ),
  });
}

export function useCompleteness() {
  const choices = useClassChoices();
  const classes = choices.data ?? [];
  const day = today();
  const options = Array.from(new Map(classes.map((row) => [row.school_year_id, row])).values())
    .map((row) => ({
      id: row.school_year_id,
      name: row.school_year_name,
      from: row.date_from,
      to: addDays(row.date_to, -1),
    }))
    .sort((a, b) => b.from.localeCompare(a.from));
  const [yearId, setYear] = useQueryValue("checkYear");
  const [classId, setClass] = useQueryValue("checkClass");
  const [from, setFrom] = useQueryValue("checkFrom");
  const [to] = useQueryValue("checkTo");
  const year =
    options.find((row) => row.id === yearId) ??
    options.find((row) => row.from <= day && day <= row.to) ??
    options[0];
  const end = year && day > year.to ? year.to : year && day < year.from ? year.from : day;
  const start = monday(end);
  const period = { from: from || (year && start < year.from ? year.from : start), to: to || end };
  const groups = classes
    .filter((row) => row.school_year_id === year?.id)
    .map((row) => ({ id: row.class_id, name: row.class_name }))
    .sort((a, b) => a.name.localeCompare(b.name, "cs", { numeric: true }));
  const selected = groups.find((row) => row.id === classId);
  const rangeError = attendancePeriodError(period.from, period.to);
  const tooLong = !rangeError && addDays(period.to, 1) > addDays(period.from, 366);
  return {
    failed: choices.isError ? choices : null,
    loading: choices.isPending,
    years: options,
    year,
    groups,
    selected,
    period,
    rangeError,
    tooLong,
    changeYear: (id: string) => setYear(id, { checkClass: "", checkFrom: "", checkTo: "" }),
    changeClass: (id: string) => setClass(id),
    changePeriod: (next: Period) => setFrom(next.from, { checkTo: next.to }),
  };
}

export function groupFindings(issues: CompletenessIssue[]) {
  const groups = new Map<
    string,
    { key: string; week: string; issue: CompletenessIssue; students: string[] }
  >();
  for (const issue of issues) {
    const key = [
      issue.code,
      issue.classbook_entry_id,
      issue.timetable_entry_id,
      issue.extra_lesson_id,
      issue.lesson_occurrence_id,
      issue.scheduled_date,
      issue.starts_at,
    ].join(":");
    const row = groups.get(key) ?? {
      key,
      week: monday(schoolDay(issue.starts_at)),
      issue,
      students: [] as string[],
    };
    if (issue.student_id) row.students.push(issue.student_id);
    groups.set(key, row);
  }
  return [...groups.values()];
}
