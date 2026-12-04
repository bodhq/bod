"use client";
import { useQuery } from "@tanstack/react-query";

import { useQueryValue } from "@/core/hooks/useQueryValue";
import { Button } from "@/core/ui/actions/Button";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { Dialog } from "@/core/ui/overlays/Dialog";
import { classbookQueries } from "@/modules/classbook/queries";
import { ChildPicker } from "@/modules/school/components/ChildPicker";

import { useOwnExcuses } from "../hooks/useOwnExcuses";
import { ExcuseHourList } from "./ExcuseHourList";
import { ExcuseRequestRow } from "./ExcuseRequestRow";
import { ExcuseSummary } from "./ExcuseSummary";

function ExcuseDetails({ id }: { id: string }) {
  const query = useQuery(classbookQueries.excuseDetail(id));
  if (query.isPending) return <LoadingState>Načítám žádost a rozhodnutí…</LoadingState>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const request = query.data;
  return (
    <div className="ui-stack excuse-detail">
      <ExcuseSummary request={request} />
      <section className="excuse-section">
        <h3 className="font-semibold">Hodiny a rozhodnutí školy</h3>
        <ExcuseHourList items={request.items} status={request.status} />
      </section>
      {!request.items.length && <p>Žádost neobsahuje žádné dostupné hodiny.</p>}
    </div>
  );
}

export function OwnExcuses() {
  const {
    confirm,
    query,
    parent,
    children,
    student,
    setStudent,
    status,
    setStatus,
    detail,
    setDetail,
    withdraw,
    requests,
    name,
  } = useOwnExcuses();
  const [, setView] = useQueryValue("view");
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          title="Moje omluvenky"
          description="Odeslané žádosti a rozhodnutí třídního učitele."
          actions={
            <Button onClick={() => setView("attendance", { student, request: "" })}>
              Nová žádost
            </Button>
          }
        />
        <div className="excuse-filters">
          {parent && <ChildPicker value={student} query={children} onChange={setStudent} all />}
          <ChoiceGroup
            label="Stav žádosti"
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: "Všechny" },
              { value: "open", label: "Čeká na vyřízení" },
              { value: "closed", label: "Vyřízené" },
              { value: "withdrawn", label: "Stažené" },
            ]}
          />
        </div>
      </Panel>
      {withdraw.isError && (
        <ErrorState title="Žádost se nepodařilo stáhnout" error={withdraw.error} />
      )}
      {query.isPending ? (
        <LoadingState>Načítám omluvenky…</LoadingState>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !requests.length ? (
        <EmptyState
          title={
            query.data.length
              ? "Zvolenému výběru neodpovídají žádné omluvenky"
              : "Zatím nemáte žádné žádosti"
          }
          description={
            query.data.length
              ? "Zkuste zobrazit všechny stavy žádostí."
              : "Žádost vytvoříte výběrem hodin v záložce Omlouvání absence."
          }
          action={
            query.data.length && status ? (
              <Button variant="outline" onClick={() => setStatus("")}>
                Zobrazit všechny stavy
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Panel
          as="ul"
          padded={false}
          className="excuse-request-list"
          aria-label="Moje žádosti o omluvení"
        >
          {requests.map((item) => (
            <ExcuseRequestRow
              key={item.id}
              request={item}
              studentName={name(item.student_id)}
              reasonAsTitle
              showStudent={parent}
              actions={
                <>
                  <Button variant="outline" onClick={() => setDetail(item.id)}>
                    Detail žádosti
                  </Button>
                  {item.status === "open" && (
                    <Button
                      variant="ghost"
                      disabled={withdraw.isPending}
                      onClick={() =>
                        confirm({
                          title: "Stáhnout žádost?",
                          description:
                            "Žádost se uzavře bez dalšího rozhodování. Dosavadní rozhodnutí zůstanou v historii.",
                          confirmLabel: "Stáhnout žádost",
                          onConfirm: () => withdraw.mutateAsync(item.id),
                        })
                      }
                    >
                      Stáhnout žádost
                    </Button>
                  )}
                </>
              }
            />
          ))}
        </Panel>
      )}
      <Dialog
        open={!!detail}
        onClose={() => setDetail("")}
        title="Omluvenka a rozhodnutí"
        initialFocus="title"
        cancelLabel="Zavřít"
        showCancel
      >
        {detail && <ExcuseDetails id={detail} />}
      </Dialog>
    </section>
  );
}
