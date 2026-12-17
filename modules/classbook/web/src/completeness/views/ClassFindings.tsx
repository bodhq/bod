import type { CompletenessIssue } from "@bod/api-client";

import {
  addDays,
  Button,
  ButtonLink,
  ChoiceGroup,
  DataTable,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  monday,
  Pagination,
  Select,
  schoolDay,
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
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("all");
  const query = useQuery(completenessQuery(classId, period, offset));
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
  const morePages = data && (offset > 0 || data.total_issues > data.limit);
  return (
    <>
      <ValueGroup>
        <Button variant="secondary" size="sm" onClick={onBack}>
          {t("completeness.school")}
        </Button>
        {data && (
          <>
            <ValueText>
              {t("completeness.regular", { count: data.checked_scheduled_lessons })}
            </ValueText>
            {!!data.checked_extra_lessons && (
              <ValueText>
                {t("completeness.extra", { count: data.checked_extra_lessons })}
              </ValueText>
            )}
            <ValueText>{t("completeness.entries", { count: data.checked_entries })}</ValueText>
            <ValueText>
              {t("completeness.participants", { count: data.checked_participants })}
            </ValueText>
          </>
        )}
      </ValueGroup>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !data ? (
        <LoadingState />
      ) : (
        <>
          {types.length > 1 && (
            <ChoiceGroup
              label={t("completeness.issue")}
              variant="filter"
              layout="wrap"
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
          {weeks.length > 1 && (
            <Select label={t("completeness.week")} value={week} onValueChange={pickWeek}>
              {weeks.map((start) => (
                <option key={start} value={start}>
                  {dates.formatRange(new Date(start), new Date(addDays(start, 6)))}
                </option>
              ))}
            </Select>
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
                  <ButtonLink href={href} variant="secondary" size="sm">
                    {issue.classbook_entry_id
                      ? t("completeness.open")
                      : t("completeness.openLesson")}
                  </ButtonLink>
                ) : null;
              }}
            />
          )}
          {morePages && (
            <Pagination
              offset={offset}
              count={data.issues.length}
              pageSize={data.limit}
              total={data.total_issues}
              pending={query.isFetching}
              onChange={(value) => {
                pickWeek("");
                setFilter("all");
                setOffset(value);
              }}
            />
          )}
          <p className="attendance-hint">{t("completeness.hint")}</p>
        </>
      )}
    </>
  );
}
