import {
  ButtonLink,
  DataTable,
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordPicker,
  schoolDay,
  shortId,
  useReferenceNames,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { DeadlinePoliciesButton } from "../policies/DeadlinePolicies";
import { useCompleteness } from "./useCompleteness";

export function CompletenessView() {
  const { t } = useTranslation("classbook");
  const { scope, setScope, offset, setOffset, query, rangeError, tooLong, valid } =
    useCompleteness();
  const names = useReferenceNames(["users"]);
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("completeness.title")}
        description={t("completeness.description")}
        actions={<DeadlinePoliciesButton />}
      />
      <div className="ui-form-grid" data-layout="filters">
        <RecordPicker
          resource="school_years"
          label={t("completeness.year")}
          value={[scope.year].filter(Boolean)}
          onChange={(ids) => setScope({ ...scope, year: ids[0] ?? "", classId: "" })}
        />
        <RecordPicker
          resource="classes"
          label={t("completeness.class")}
          value={[scope.classId].filter(Boolean)}
          filter={(row) => row.school_year_id === scope.year}
          onChange={(ids) => setScope({ ...scope, classId: ids[0] ?? "" })}
        />
        <DateRangePicker
          label={t("completeness.period")}
          value={{ from: scope.from, to: scope.to }}
          onChange={(range) => setScope({ ...scope, ...range })}
          presets
          error={rangeError || (tooLong ? t("completeness.range") : undefined)}
        />
      </div>
      {!valid ? (
        <EmptyState title={t("completeness.choose")} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          <ValueGroup>
            <ValueText>
              {t("completeness.regular", { count: query.data.checked_scheduled_lessons })}
            </ValueText>
            <ValueText>
              {t("completeness.extra", { count: query.data.checked_extra_lessons })}
            </ValueText>
            <ValueText>
              {t("completeness.entries", { count: query.data.checked_entries })}
            </ValueText>
            <ValueText>
              {t("completeness.participants", { count: query.data.checked_participants })}
            </ValueText>
            <ValueText tone={query.data.total_issues ? "warning" : "neutral"}>
              {t("completeness.findings", { count: query.data.total_issues })}
            </ValueText>
          </ValueGroup>
          <p>{t("completeness.countHint")}</p>
          {!query.data.issues.length ? (
            <EmptyState title={t("completeness.empty")} description={t("completeness.emptyHint")} />
          ) : (
            <DataTable
              label={t("completeness.caption")}
              rows={query.data.issues}
              getKey={(row) =>
                [
                  row.code,
                  row.classbook_entry_id,
                  row.timetable_entry_id,
                  row.extra_lesson_id,
                  row.student_id,
                  row.starts_at,
                ].join(":")
              }
              columns={[
                {
                  key: "issue",
                  label: t("completeness.issue"),
                  render: (row) => t(`completeness.${row.code}`),
                },
                {
                  key: "time",
                  label: t("completeness.time"),
                  render: (row) => <DateText value={row.starts_at} includeTime />,
                },
                {
                  key: "student",
                  label: t("completeness.student"),
                  render: (row) =>
                    row.student_id
                      ? (names.users?.[row.student_id] ??
                        t("completeness.unknown", { id: shortId(row.student_id) }))
                      : "—",
                },
                {
                  key: "action",
                  label: t("completeness.open"),
                  render: (row) =>
                    row.classbook_entry_id ? (
                      <ButtonLink
                        variant="secondary"
                        size="sm"
                        href={`/app/classbook?${new URLSearchParams({ view: "lessons", journalScope: "school", den: schoolDay(row.starts_at), hodina: row.classbook_entry_id })}`}
                      >
                        {t("completeness.open")}
                      </ButtonLink>
                    ) : null,
                },
              ]}
            />
          )}
          <Pagination
            offset={offset}
            count={query.data.issues.length}
            pageSize={50}
            total={query.data.total_issues}
            pending={query.isFetching}
            onChange={setOffset}
          />
          <p>{t("completeness.hint")}</p>
        </>
      )}
    </Panel>
  );
}
