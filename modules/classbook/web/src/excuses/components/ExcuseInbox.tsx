import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  searchText,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classbookQueries } from "../../workspace/queries";
import { ExcuseRequestLoading, ExcuseRequestRow } from "./ExcuseRequestRow";
import { ExcuseReview } from "./ExcuseReview";

export function ExcuseInbox() {
  const { t } = useTranslation("classbook");
  const [search, setSearch] = useState("");
  const [selected, selectRequest] = useQueryValue("request");
  const setSelected = (id: string | null) => selectRequest(id ?? "");
  const query = useQuery(classbookQueries.inbox());
  const requests = (query.data ?? []).filter((request) =>
    searchText(`${request.student_name} ${request.reason}`).includes(searchText(search)),
  );
  return (
    <section className="ui-stack" aria-label={moduleI18n.t("classbook:copy.requestsToProcess")}>
      <Panel as="div" className="ui-stack">
        <PanelHeader
          title={moduleI18n.t("classbook:copy.excuseRequestsToProcess")}
          description={t("excuses.inboxDescription")}
        />
        {query.isSuccess && (
          <ValueGroup>
            <ValueText tone={query.data.length ? "warning" : "neutral"}>
              {moduleI18n.t("classbook:copy.waitingToBeProcessed")}
              {query.data.length}
            </ValueText>
          </ValueGroup>
        )}
        <Input
          type="search"
          label={moduleI18n.t("classbook:copy.findAnExcuseRequest")}
          placeholder={moduleI18n.t("classbook:copy.studentNameOrReason")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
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
          <EmptyState
            title={moduleI18n.t("classbook:copy.noExcuseRequestsMatchTheSearch")}
            action={
              <Button variant="secondary" onClick={() => setSearch("")}>
                {moduleI18n.t("classbook:copy.clearSearch")}
              </Button>
            }
          />
        ) : (
          <ul
            className="ui-plain-list"
            aria-label={moduleI18n.t("classbook:copy.requestsToProcess")}
          >
            {requests.map((request) => (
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
        )}
      </Panel>
      {selected && <ExcuseReview key={selected} id={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
