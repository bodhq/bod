import {
  Badge,
  BadgeGroup,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  searchText,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classbookQueries } from "../queries";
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
    <section className="ui-stack" aria-label="Žádosti k vyřízení">
      <Panel as="div" className="ui-stack">
        <PanelHeader title="Omluvenky k vyřízení" description={t("excuses.inboxDescription")} />
        {query.isSuccess && (
          <BadgeGroup>
            <Badge tone={query.data.length ? "warning" : "neutral"}>
              Čeká na vyřízení: {query.data.length}
            </Badge>
          </BadgeGroup>
        )}
        <Input
          type="search"
          label="Hledat omluvenku"
          placeholder="Jméno žáka nebo důvod…"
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
            title="Nemáte žádné žádosti k vyřízení"
            description="Zobrazují se jen žádosti, o kterých můžete rozhodnout. Pro třídního učitele musí být účet přiřazený ke třídě žáka."
          />
        ) : !requests.length ? (
          <EmptyState
            title="Žádná omluvenka neodpovídá hledání"
            action={
              <Button variant="secondary" onClick={() => setSearch("")}>
                Zrušit hledání
              </Button>
            }
          />
        ) : (
          <ul className="ui-plain-list" aria-label="Žádosti k vyřízení">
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
                    aria-label={`Vyřídit žádost: ${request.student_name}`}
                    onClick={() => setSelected(request.id)}
                  >
                    Vyřídit žádost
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
