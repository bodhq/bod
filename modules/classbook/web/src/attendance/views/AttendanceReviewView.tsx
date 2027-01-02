import {
  Badge,
  ChoiceGroup,
  DateRangePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  MasterDetail,
  PaneItem,
  Panel,
  PanelHeader,
  PanelToolbar,
  Select,
  SelectionList,
  Skeleton,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { MyDelegationsButton } from "../../delegations/views/DelegationsView";
import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { deadlineFilters, reviewStates, reviewStatus } from "../attendance-review";
import { StudentAttendance } from "../components/StudentAttendance";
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
              : t("review.rangeHint")
          }
        />
        <PanelToolbar
          align="end"
          actions={
            <>
              <MyDelegationsButton />
              <DeadlinePoliciesButton />
            </>
          }
        >
          <DateRangePicker
            disabled={locked}
            aria-label={t("review.period")}
            value={period}
            onChange={setPeriod}
            error={rangeError || undefined}
            presets
          />

          <Input
            type="search"
            disabled={locked}
            aria-label={t("review.search")}
            placeholder={t("review.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <Select
            searchable
            disabled={locked || query.isPending || (!groups.length && !group)}
            aria-label={t("review.group")}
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
            aria-label={t("review.deadlineFilter")}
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
        </PanelToolbar>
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
                      trailing={
                        <ValueText>
                          <span className="sr-only">{t("desk.count")} </span>
                          {row.records.length}
                        </ValueText>
                      }
                      selected={row.id === active?.id}
                      onSelect={() => openStudent(row.id)}
                      disabled={locked}
                    >
                      <span className="student-context">
                        <span>{row.groups}</span>
                        <span>
                          {t(
                            filter === "unresolved"
                              ? "review.oldest"
                              : "review.firstVisibleAbsence",
                          )}{" "}
                          {dateLabel(first.starts_at)}
                        </span>
                      </span>
                      {filter === "all" && (
                        <ValueGroup>
                          {reviewStates.map((state) => {
                            const count = row.records.filter(
                              (record) => record.excuse_state === state,
                            ).length;
                            return count ? (
                              <Badge key={state} kind="status" tone={reviewStatus[state].tone}>
                                {t(reviewStatus[state].key)}: {count}
                              </Badge>
                            ) : null;
                          })}
                        </ValueGroup>
                      )}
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
