import {
  Button,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  MoreRows,
  i18n as moduleI18n,
  NoResults,
  Panel,
  PanelHeader,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useRef } from "react";

import { MyDelegationsButton } from "../../delegations/views/DelegationsView";
import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { useExcuseInbox } from "../hooks/useExcuseInbox";
import { ExcuseRequestLoading, ExcuseRequestRow } from "./ExcuseRequestRow";
import { ExcuseReview } from "./ExcuseReview";

export function ExcuseInbox() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("classbook");
  const {
    query,
    search,
    setSearch,
    selected,
    setSelected,
    requests,
    page,
    pageSize,
    pageOffset,
    setOffset,
  } = useExcuseInbox();
  return (
    <section className="ui-stack" aria-label={moduleI18n.t("classbook:copy.requestsToProcess")}>
      <Panel as="div" stack>
        <PanelHeader
          variant="page"
          title={moduleI18n.t("classbook:copy.excuseRequestsToProcess")}
          description={t("excuses.inboxDescription")}
          actions={
            <>
              <MyDelegationsButton />
              <DeadlinePoliciesButton />
            </>
          }
        />
        {query.isSuccess && (
          <ValueGroup>
            <ValueText tone={query.data.length ? "warning" : "neutral"}>
              {t("excuses.pendingRequests", { count: query.data.length })}
            </ValueText>
          </ValueGroup>
        )}
        <FormGrid layout="filters">
          <Input
            ref={searchRef}
            type="search"
            label={moduleI18n.t("classbook:copy.findAnExcuseRequest")}
            placeholder={moduleI18n.t("classbook:copy.studentNameOrReason")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FormGrid>
        {query.isPending ? (
          <LoadingState
            placeholder={
              <ul className="ui-plain-list">
                <ExcuseRequestLoading />
                <ExcuseRequestLoading />
                <ExcuseRequestLoading />
              </ul>
            }
          />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !query.data.length ? (
          <EmptyState
            title={moduleI18n.t("classbook:copy.youHaveNoRequestsToProcess")}
            description={moduleI18n.t("classbook:copy.onlyRequestsYouAreAllowedToDecide")}
          />
        ) : !requests.length ? (
          <NoResults
            searchRef={searchRef}
            title={moduleI18n.t("classbook:copy.noExcuseRequestsMatchTheSearch")}
            onClear={() => setSearch("")}
            clearLabel={moduleI18n.t("classbook:copy.clearSearch")}
          />
        ) : (
          <>
            {search.trim() && (
              <ValueText>{t("excuses.searchResults", { count: requests.length })}</ValueText>
            )}
            <ul
              className="ui-plain-list"
              aria-label={moduleI18n.t("classbook:copy.requestsToProcess")}
            >
              {page.map((request) => (
                <ExcuseRequestRow
                  key={request.id}
                  request={request}
                  studentName={request.student_name}
                  pendingHours={request.pending_count}
                  period={
                    request.starts_at && request.ends_at
                      ? { from: request.starts_at, to: request.ends_at }
                      : undefined
                  }
                  actions={
                    <Button
                      variant="secondary"
                      aria-label={moduleI18n.t("classbook:copy.processRequest", {
                        value0: request.student_name,
                      })}
                      onClick={() => setSelected(request.id)}
                    >
                      {moduleI18n.t("classbook:copy.processRequest2")}
                    </Button>
                  }
                />
              ))}
            </ul>
            {requests.length > pageSize && (
              <MoreRows
                offset={pageOffset}
                total={requests.length}
                pageSize={pageSize}
                onChange={setOffset}
              />
            )}
          </>
        )}
      </Panel>
      {selected && <ExcuseReview key={selected} id={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
