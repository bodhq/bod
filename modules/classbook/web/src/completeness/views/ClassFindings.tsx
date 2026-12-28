import type { CompletenessIssue } from "@bod/api-client";

import {
  addDays,
  BackButton,
  ChoiceGroup,
  DataTable,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  FormGrid,
  LoadingState,
  LoadMore,
  monday,
  NavigationLink,
  Select,
  schoolDay,
  usePageSeries,
  usePermissions,
  useReferenceNames,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { timetableQueries } from "@bod/timetable";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classbookQueries } from "../../workspace/queries";
import { completenessQuery, groupFindings, type Period } from "../hooks/useCompleteness";

function lessonHref(row: CompletenessIssue, canReadSchedule: boolean) {
  const target =
    row.classbook_entry_id ??
    (canReadSchedule && row.timetable_entry_id && row.scheduled_date
      ? [row.timetable_entry_id, row.scheduled_date].join(":")
      : null);
  if (!target) return null;
  const query = new URLSearchParams({
    view: "lessons",
    journalScope: "school",
    den: schoolDay(row.starts_at),
    hodina: target,
  });
  return `/app/classbook?${query}`;
}

export function ClassFindings({
  classId,
  period,
  onBack,
}: {
  classId: string;
  period: Period;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation("classbook");
  const dates = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: "medium",
    timeZone: "UTC",
  });

  const [filter, setFilter] = useState("all");
  const query = usePageSeries((offset) => completenessQuery(classId, period, offset), {
    size: 500,
    count: (p) => p.issues.length,
    total: (p) => p.total_issues,
    merge: (pages) => ({ ...pages[0], issues: pages.flatMap((p) => p.issues) }),
  });
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
  const can = usePermissions();
  const canReadSchedule = can("timetable.read");
  const [pickedWeek, pickWeek] = useState("");
  const data = query.data;
  const findings = groupFindings(data?.issues ?? []);
  const types = [...new Set(findings.map((row) => row.issue.code))];
  const active = types.some((code) => code === filter) ? filter : "all";
  const filtered = findings.filter((row) => active === "all" || row.issue.code === active);
  const weeks = [...new Set(filtered.map((row) => row.week))].sort();
  const week = weeks.includes(pickedWeek) ? pickedWeek : (weeks[0] ?? monday(period.from));
  const rows = filtered.filter((row) => row.week === week);
  const end = addDays(week, 7);
  const schedule = useQuery({
    ...timetableQueries.week(week, end),
    enabled: canReadSchedule && rows.some((row) => !!row.issue.timetable_entry_id),
  });
  const entries = useQuery({
    ...classbookQueries.lessons({ from: week, to: end }),
    enabled: rows.some((row) => !!row.issue.classbook_entry_id),
  });
  const timetable = new Map(
    schedule.data?.map((row) => [[row.timetable_entry_id, row.scheduled_date].join(":"), row]),
  );
  const journal = new Map(entries.data?.map((row) => [row.id, row]));
  const morePages = query.continuation.hasMore;
  return (
    <>
      <div className="classbook-back">
        <BackButton label={t("desk.classes")} onClick={onBack} />
      </div>
      {data && (
        <DetailList
          layout="metrics"
          items={[
            {
              key: "lessons",
              label: t("desk.checked"),
              value: data.checked_scheduled_lessons + data.checked_extra_lessons,
            },
            { key: "records", label: t("desk.scope"), value: data.checked_entries },
            { key: "people", label: t("desk.people"), value: data.checked_participants },
            { key: "issues", label: t("desk.check"), value: data.total_issues },
          ]}
        />
      )}
      {data && data.checked_extra_lessons > 0 && (
        <ValueGroup>
          <ValueText>
            {t("completeness.regular", { count: data.checked_scheduled_lessons })}
          </ValueText>
          <ValueText>{t("completeness.extra", { count: data.checked_extra_lessons })}</ValueText>
        </ValueGroup>
      )}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !data ? (
        <LoadingState />
      ) : (
        <>
          {(types.length > 1 || weeks.length > 1) && (
            <FormGrid layout="filters">
              {weeks.length > 1 && (
                <Select label={t("completeness.week")} value={week} onValueChange={pickWeek}>
                  {weeks.map((start) => (
                    <option key={start} value={start}>
                      {dates.formatRange(new Date(start), new Date(addDays(start, 6)))}
                    </option>
                  ))}
                </Select>
              )}
              {types.length > 1 && (
                <ChoiceGroup
                  label={t("completeness.issue")}
                  variant="filter"
                  layout="scroll"
                  stretch={false}
                  value={active}
                  onChange={setFilter}
                  options={[
                    {
                      value: "all",
                      label: morePages ? t("completeness.onPage") : t("completeness.all"),
                    },
                    ...types.map((code) => ({ value: code, label: t(`completeness.${code}`) })),
                  ]}
                />
              )}
            </FormGrid>
          )}
          {!data.total_issues ? (
            <EmptyState title={t("completeness.empty")} description={t("completeness.emptyHint")} />
          ) : (
            <DataTable
              compact
              label={t("completeness.caption")}
              rows={rows}
              getKey={(row) => row.key}
              columns={[
                {
                  key: "lesson",
                  label: t("completeness.time"),
                  render: ({ issue }) => {
                    const planned = timetable.get(
                      [issue.timetable_entry_id, issue.scheduled_date].join(":"),
                    );
                    const written = issue.classbook_entry_id
                      ? journal.get(issue.classbook_entry_id)
                      : undefined;
                    const subject =
                      planned?.subject_name ?? (written && names.subjects?.[written.subject_id]);
                    const teacher =
                      planned?.teacher_name ??
                      (written && names.users?.[written.actual_teacher_id]);
                    const group =
                      planned?.group_name ?? (written && names.teaching_groups?.[written.group_id]);
                    return (
                      <div>
                        {subject && (
                          <div>
                            <strong>{subject}</strong>
                          </div>
                        )}
                        <ValueGroup>
                          <DateText value={issue.starts_at} includeTime />
                          {group && <ValueText>{group}</ValueText>}
                        </ValueGroup>
                        {teacher && <p className="attendance-hint">{teacher}</p>}
                      </div>
                    );
                  },
                },
                {
                  key: "issue",
                  label: t("completeness.issue"),
                  render: ({ issue, students }) => {
                    const labels = students.map((id) => names.users?.[id]).filter(Boolean);
                    return (
                      <div>
                        {t(`completeness.${issue.code}`)}
                        {students.length > 0 && (
                          <div>
                            <ValueText>
                              {labels.length === students.length && labels.length <= 4
                                ? labels.join(", ")
                                : t("completeness.students", { count: students.length })}
                            </ValueText>
                          </div>
                        )}
                      </div>
                    );
                  },
                },
              ]}
              actions={({ issue }) => {
                const href = lessonHref(issue, canReadSchedule);
                return href ? (
                  <NavigationLink href={href}>
                    {issue.classbook_entry_id
                      ? t("completeness.open")
                      : t("completeness.openLesson")}
                  </NavigationLink>
                ) : null;
              }}
            />
          )}
          {morePages && <LoadMore {...query.continuation} />}
          <p className="attendance-hint">{t("completeness.hint")}</p>
        </>
      )}
    </>
  );
}
