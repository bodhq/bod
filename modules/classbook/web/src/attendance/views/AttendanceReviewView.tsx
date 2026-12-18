import {
  Button,
  ButtonLink,
  ChoiceGroup,
  DataTable,
  DateRangePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  NavigationButton,
  Panel,
  PanelHeader,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";

import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { deadlineFilters, reviewStates, reviewStatus } from "../attendance-review";
import { StudentAttendanceDialog } from "../components/StudentAttendanceDialog";
import { useAttendanceReview } from "../hooks/useAttendanceReview";

export function AttendanceReviewView() {
  const { t } = useTranslation("classbook");
  const model = useAttendanceReview();
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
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
    deadline,
    setDeadline,
    visible,
    rangeError,
  } = model;
  const activeDeadline = deadlineFilters.find((value) => value === deadline);
  const selected = visible.filter((row) => row.student_id === student);
  return (
    <Panel className="ui-stack attendance-review">
      <PanelHeader
        title={t("review.title")}
        description={
          query.isSuccess && !rangeError
            ? t("review.resultCount", { students: students.length, lessons: visible.length })
            : undefined
        }
        actions={<DeadlinePoliciesButton />}
      />
      <ChoiceGroup
        label={t("review.filter")}
        variant="filter"
        layout="grid"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "unresolved", label: t("review.toResolve") },
          { value: "pending", label: t("review.pendingRequests") },
          { value: "unexcused", label: t("review.unexcused") },
          { value: "all", label: t("review.all") },
        ]}
      />
      <div className="review-filters">
        <DateRangePicker
          label={t("review.period")}
          value={period}
          onChange={setPeriod}
          error={rangeError || undefined}
          presets
        />
        <div className="review-search">
          <Input
            type="search"
            label={t("review.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="review-toggle">
            <NavigationButton
              title={t("review.moreFilters")}
              aria-label={t("review.moreFilters")}
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
            </NavigationButton>
          </div>
        </div>
        <div id={filtersId} className="review-additional" data-open={filtersOpen}>
          <Select
            searchable
            disabled={query.isPending || (!groups.length && !group)}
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
          <Select label={t("review.deadlineFilter")} value={deadline} onValueChange={setDeadline}>
            <option value="all">{t("review.noDeadlineFilter")}</option>
            {deadlineFilters.map((value) => (
              <option key={value} value={value}>
                {t(`deadline.${value}`)}
              </option>
            ))}
          </Select>
        </div>
        {!filtersOpen && (group || deadline !== "all") && (
          <div className="review-toggle">
            <ValueGroup>
              {group && <ValueText>{groups.find(([id]) => id === group)?.[1]}</ValueText>}
              {activeDeadline && <ValueText>{t(`deadline.${activeDeadline}`)}</ValueText>}
            </ValueGroup>
          </div>
        )}
      </div>
      {deadline !== "all" && <p className="attendance-hint">{t("deadline.hint")}</p>}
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
                render: (row) => (
                  <div>
                    <strong>{row.name}</strong>
                    <p className="attendance-hint">{row.groups}</p>
                  </div>
                ),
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
            actions={(row) =>
              row.request ? (
                <ButtonLink size="sm" href={`/app/classbook?view=decide&request=${row.request}`}>
                  {t("review.openRequest")}
                </ButtonLink>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setStudent(row.id)}>
                  {t("review.open")}
                </Button>
              )
            }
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
