import {
  ChoiceGroup,
  DateRangePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  MasterDetail,
  NavigationButton,
  PaneItem,
  Panel,
  PanelHeader,
  Select,
  SelectionList,
  Skeleton,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";

import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { deadlineFilters, reviewStates, reviewStatus } from "../attendance-review";
import { StudentAttendance } from "../components/StudentAttendance";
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
    active,
    detail,
    decision,
    openStudent,
    students,
    deadline,
    setDeadline,
    visible,
    rangeError,
  } = model;
  const activeDeadline = deadlineFilters.find((value) => value === deadline);
  const locked = decision.pending;
  return (
    <Panel className="ui-stack attendance-review" data-detail={detail}>
      <div className="ui-stack review-toolbar" data-compact="true">
        <PanelHeader
          variant="page"
          title={t("review.title")}
          description={
            query.isSuccess && !rangeError
              ? t("review.resultCount", { students: students.length, lessons: visible.length })
              : undefined
          }
          actionLayout="inline"
          actions={<DeadlinePoliciesButton />}
        />
        <ChoiceGroup
          label={t("review.filter")}
          variant="filter"
          layout="grid"
          disabled={locked}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "unresolved", label: t("review.toResolve") },
            { value: "pending", label: t("review.pendingRequests") },
            { value: "unexcused", label: t("review.unexcused") },
            { value: "all", label: t("review.all") },
          ]}
        />
        <div className="review-filters ui-filter-surface">
          <DateRangePicker
            disabled={locked}
            label={t("review.period")}
            value={period}
            onChange={setPeriod}
            error={rangeError || undefined}
            presets
          />
          <div className="review-search">
            <Input
              type="search"
              disabled={locked}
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
              disabled={locked || query.isPending || (!groups.length && !group)}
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
            <Select
              disabled={locked}
              label={t("review.deadlineFilter")}
              value={deadline}
              onValueChange={setDeadline}
            >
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
      </div>
      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {!rangeError &&
        (query.isLoading ? (
          <div className="ui-stack" aria-busy="true">
            <Skeleton variant="control" />
            <Skeleton variant="control" />
            <Skeleton variant="control" />
          </div>
        ) : !students.length && !decision.dirty ? (
          !query.isError && (
            <EmptyState title={t("review.empty")} description={t("review.emptyDescription")} />
          )
        ) : (
          <MasterDetail
            active={detail}
            detailKey={active?.id}
            navigation={
              <SelectionList aria-label={t("review.students")}>
                {students.map((row) => {
                  const first = row.records[0];
                  return (
                    <PaneItem
                      key={row.id}
                      title={row.name}
                      selected={row.id === active?.id}
                      onSelect={() => openStudent(row.id)}
                      disabled={locked}
                    >
                      <span className="attendance-hint">{row.groups}</span>
                      <ValueGroup>
                        {reviewStates.map((state) => {
                          const count = row.records.filter(
                            (record) => record.excuse_state === state,
                          ).length;
                          return count ? (
                            <ValueText key={state} tone={reviewStatus[state].tone}>
                              {t(reviewStatus[state].key)}: {count}
                            </ValueText>
                          ) : null;
                        })}
                        <span className="attendance-hint">
                          {t(
                            filter === "unresolved"
                              ? "review.oldest"
                              : "review.firstVisibleAbsence",
                          )}{" "}
                          {dateLabel(first.starts_at)}
                        </span>
                      </ValueGroup>
                    </PaneItem>
                  );
                })}
              </SelectionList>
            }
          >
            <StudentAttendance key={active?.id} model={model} />
          </MasterDetail>
        ))}
    </Panel>
  );
}
