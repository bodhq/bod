import {
  Button,
  ChoiceGroup,
  DataTable,
  DateRangePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  Panel,
  PanelHeader,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { reviewStates, reviewStatus } from "../attendance-review";
import { StudentAttendanceDialog } from "../components/StudentAttendanceDialog";
import { useAttendanceReview } from "../hooks/useAttendanceReview";

export function AttendanceReviewView() {
  const { t } = useTranslation("classbook");
  const model = useAttendanceReview();
  const {
    period,
    setPeriod,
    query,
    groups,
    group,
    setGroup,
    filter,
    setFilter,
    search,
    setSearch,
    student,
    setStudent,
    students,
    records,
    rangeError,
  } = model;
  const selected = records.filter((row) => row.student_id === student);
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("review.title")} description={t("review.description")} />
      <div className="classbook-filter-bar">
        <DateRangePicker
          fieldWidth="standard"
          label={t("review.period")}
          value={period}
          onChange={setPeriod}
          error={rangeError || undefined}
          presets
        />
        <Select fieldWidth="short" label={t("review.group")} value={group} onValueChange={setGroup}>
          <option value="">{t("review.allGroups")}</option>
          {groups.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Input
          fieldWidth="standard"
          label={t("review.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <ChoiceGroup
        label={t("review.filter")}
        value={filter}
        onChange={setFilter}
        options={[
          { value: "unresolved", label: t("review.toResolve") },
          { value: "unexcused", label: t("review.unexcused") },
          { value: "all", label: t("review.all") },
        ]}
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        !rangeError &&
        (!query.isLoading && !students.length ? (
          <EmptyState title={t("review.empty")} description={t("review.emptyDescription")} />
        ) : (
          <DataTable
            label={t("review.title")}
            rows={students}
            getKey={(row) => row.id}
            pending={query.isLoading}
            columns={[
              {
                key: "student",
                label: t("review.student"),
                render: (row) => <strong>{row.name}</strong>,
              },
              {
                key: "status",
                label: t("review.status"),
                render: (row) => (
                  <ValueGroup>
                    {reviewStates.map((state) => {
                      const count = row.records.filter(
                        (record) => record.excuse_state === state,
                      ).length;
                      return count ? (
                        <ValueText key={state} tone={reviewStatus[state].tone}>
                          {t(reviewStatus[state].key)}
                          {": "}
                          {count}
                        </ValueText>
                      ) : null;
                    })}
                  </ValueGroup>
                ),
              },
              {
                key: "oldest",
                label: t("review.oldest"),
                render: (row) => {
                  const first = row.records.find(
                    (record) => !["excused", "unexcused"].includes(record.excuse_state),
                  );
                  return first ? (
                    <ValueText>{dateLabel(first.starts_at)}</ValueText>
                  ) : (
                    <span>{"—"}</span>
                  );
                },
              },
            ]}
            actions={(row) => (
              <Button variant="secondary" size="sm" onClick={() => setStudent(row.id)}>
                {t("review.open")}
              </Button>
            )}
          />
        ))
      )}
      {!!student && (
        <StudentAttendanceDialog
          key={student}
          name={selected[0]?.student_name ?? ""}
          records={selected}
          busy={query.isFetching}
          onClose={() => setStudent("")}
        />
      )}
    </Panel>
  );
}
