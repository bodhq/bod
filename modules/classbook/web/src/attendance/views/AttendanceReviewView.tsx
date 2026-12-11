import {
  Button,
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
  ViewSwitcher,
} from "@bod/core";

import { DeadlinePoliciesButton } from "../../policies/DeadlinePolicies";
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
    scoped,
    visible,
    rangeError,
  } = model;
  const selected = scoped.filter((row) => row.student_id === student);
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("review.title")}
        description={t("review.description")}
        actions={<DeadlinePoliciesButton />}
      />
      <div className="classbook-filter-bar">
        <DateRangePicker
          fieldWidth="standard"
          label={t("review.period")}
          value={period}
          onChange={setPeriod}
          error={rangeError || undefined}
          presets
        />
        <Select
          searchable
          disabled={query.isPending || !groups.length}
          fieldWidth="short"
          label={t("review.group")}
          value={group}
          onValueChange={setGroup}
        >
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
      <ViewSwitcher
        label={t("review.filter")}
        value={filter}
        onChange={setFilter}
        items={[
          { id: "unresolved", title: t("review.toResolve") },
          { id: "pending", title: t("review.pendingRequests") },
          { id: "unexcused", title: t("review.unexcused") },
          { id: "all", title: t("review.all") },
        ]}
      />
      <p>
        {t(
          filter === "pending"
            ? "review.pendingHint"
            : filter === "unresolved"
              ? "review.actionableHint"
              : "review.scopeHint",
        )}
      </p>
      {query.isSuccess && !rangeError && (
        <ValueText>
          {t("review.resultCount", { students: students.length, lessons: visible.length })}
        </ValueText>
      )}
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
                label: t(filter === "unresolved" ? "review.oldest" : "review.firstVisibleAbsence"),
                render: (row) => {
                  const first = row.records[0];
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
          name={selected[0]?.student_name ?? t("review.student")}
          records={selected}
          busy={query.isFetching}
          onClose={() => setStudent("")}
        />
      )}
    </Panel>
  );
}
