import {
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  i18n as moduleI18n,
  NoResults,
  Panel,
  PanelHeader,
  PanelToolbar,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useRef } from "react";

import { MyDelegationsButton } from "../../delegations/views/DelegationsView";
import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { useExcuseInbox } from "../hooks/useExcuseInbox";
import { ExcuseRequestLoading, ExcuseRequestRow } from "./ExcuseRequestRow";
import { ExcuseReview } from "./ExcuseReview";

export function ExcuseInbox({ readOnly = false }: { readOnly?: boolean } = {}) {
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
    <section
      className="ui-stack"
      aria-label={t(readOnly ? "copy.excuseRequests" : "copy.requestsToProcess")}
    >
      <Panel as="div" stack>
        <PanelHeader
          variant="page"
          title={t(readOnly ? "copy.excuseRequests" : "copy.excuseRequestsToProcess")}
          description={
            readOnly
              ? t("excuses.readOnly")
              : query.isSuccess
                ? t("excuses.pendingRequests", { count: query.data.length })
                : t("excuses.inboxDescription")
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
          <Input
            ref={searchRef}
            type="search"
            label={moduleI18n.t("classbook:copy.findAnExcuseRequest")}
            placeholder={moduleI18n.t("classbook:copy.studentNameOrReason")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </PanelToolbar>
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
            title={t(readOnly ? "excuses.noneToRead" : "copy.youHaveNoRequestsToProcess")}
            description={readOnly ? undefined : t("copy.onlyRequestsYouAreAllowedToDecide")}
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
              aria-label={t(readOnly ? "copy.excuseRequests" : "copy.requestsToProcess")}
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
                  actions={null}
                  open={{
                    label: t(readOnly ? "copy.requestDetails" : "copy.processRequest2"),
                    onClick: () => setSelected(request.id),
                  }}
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
