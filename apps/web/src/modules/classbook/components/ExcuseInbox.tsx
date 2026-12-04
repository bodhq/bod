"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useQueryValue } from "@/core/hooks/useQueryValue";
import { searchText } from "@/core/search";
import { Button } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Input } from "@/core/ui/forms/Input";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { classbookQueries } from "@/modules/classbook/queries";

import { ExcuseRequestRow } from "./ExcuseRequestRow";
import { ExcuseReview } from "./ExcuseReview";

export function ExcuseInbox() {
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
        <PanelHeader
          title="Omluvenky k vyřízení"
          description="Žádosti žáků vašich tříd, od nejstarší. Vyberte hodiny, které chcete omluvit nebo zamítnout."
        />
        {query.isSuccess && (
          <BadgeGroup>
            <Badge tone={query.data.length ? "info" : "neutral"}>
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
      </Panel>
      {query.isPending ? (
        <LoadingState>Načítám omluvenky…</LoadingState>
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
            <Button variant="outline" onClick={() => setSearch("")}>
              Zrušit hledání
            </Button>
          }
        />
      ) : (
        <Panel
          as="ul"
          padded={false}
          className="excuse-request-list"
          aria-label="Žádosti k vyřízení"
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
                  variant="outline"
                  aria-label={`Vyřídit žádost: ${request.student_name}`}
                  onClick={() => setSelected(request.id)}
                >
                  Vyřídit žádost
                </Button>
              }
            />
          ))}
        </Panel>
      )}
      {selected && <ExcuseReview key={selected} id={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
