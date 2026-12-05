"use client";

import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { Button } from "@/core/ui/actions/Button";
import { Badge } from "@/core/ui/feedback/Badge";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { Panel } from "@/core/ui/layout/Panel";

type Model = Pick<
  ReturnType<typeof useTimetableStudio>,
  | "setShowChecks"
  | "remaining"
  | "excess"
  | "unset"
  | "conflicts"
  | "setInspectedId"
  | "label"
  | "assignments"
  | "planning"
  | "week"
  | "slots"
  | "publication"
  | "diagnostics"
  | "canDiagnose"
  | "writable"
  | "setWeekId"
>;
export function PublicationChecks({
  model,
  onLocate,
  dismissible = true,
  onPrepare,
}: {
  model: Model;
  onLocate?: () => void;
  dismissible?: boolean;
  onPrepare?: (step: string) => void;
}) {
  const {
    setShowChecks,
    remaining,
    unset,
    conflicts,
    setInspectedId,
    setWeekId,
    label,
    assignments,
    canDiagnose,
    writable,
  } = model;
  return (
    <Panel id="publication-checks" tabIndex={-1} padded={false} as="div" className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Kontrola před publikací</h3>
        {dismissible && (
          <Button variant="outline" size="sm" onClick={() => setShowChecks(false)}>
            Zavřít kontrolu
          </Button>
        )}
      </div>
      <p className="text-sm text-(--color-muted-foreground)">
        Místní přehled ukazuje vybraný týden. Serverová diagnostika kontroluje konkrétní data a
        opakování napříč návrhem.
      </p>
      <div className="space-y-2 border-b border-(--color-border) pb-4" role="status">
        <h4 className="font-medium">Kontrola celého rozvrhu na serveru</h4>
        {!writable ? (
          <p className="text-sm text-(--color-muted-foreground)">
            Publikační kontrola se spouští pro pracovní návrh.
          </p>
        ) : model.publication.isPending ? (
          <p>Ověřuji všechny týdny a podklady…</p>
        ) : model.publication.isError ? (
          <ErrorState error={model.publication.error} />
        ) : model.publication.data?.can_publish ? (
          <p className="text-sm text-(--color-success)">
            Rozvrh lze publikovat. Server při publikaci provede kontrolu znovu.
          </p>
        ) : (
          model.publication.data?.issues.map((issue) => (
            <p key={issue.code} className="text-sm text-(--color-warning)">
              {issue.message}
            </p>
          ))
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={model.publication.isFetching}
          onClick={() => model.publication.refetch()}
        >
          Zopakovat kontrolu
        </Button>
      </div>
      <section className="space-y-3" aria-labelledby="full-diagnostics-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 id="full-diagnostics-title" className="font-medium">
            Diagnostika všech týdnů
          </h4>
          {model.diagnostics.data && (
            <p className="text-xs text-(--color-muted-foreground)">
              Součet měkkých porušení: {model.diagnostics.data.soft_penalty ?? 0}
            </p>
          )}
        </div>
        {!canDiagnose ? (
          <p className="text-sm text-(--color-muted-foreground)">
            Úplná diagnostika vyžaduje oprávnění k úpravám rozvrhu.
          </p>
        ) : model.diagnostics.isPending ? (
          <p className="text-sm text-(--color-muted-foreground)">
            Kontroluji konkrétní termíny a opakování…
          </p>
        ) : model.diagnostics.isError ? (
          <ErrorState
            error={model.diagnostics.error}
            action={
              <Button variant="outline" size="sm" onClick={() => model.diagnostics.refetch()}>
                Zkusit znovu
              </Button>
            }
          />
        ) : model.diagnostics.data?.issues.length ? (
          <ul className="space-y-2">
            {model.diagnostics.data.issues.map((issue) => {
              const entryId = issue.entry_ids?.[0];
              return (
                <li
                  key={JSON.stringify(issue)}
                  className="rounded-lg border border-(--theme-border-subtle) p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={issue.severity === "error" ? "danger" : "warning"}>
                      {issue.severity === "error" ? "Chyba" : "Upozornění"}
                    </Badge>
                    <span className="text-sm font-medium">{issue.message}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--color-muted-foreground)">
                    {issue.first_date && <span>Od {issue.first_date}</span>}
                    {(issue.occurrences ?? 0) > 1 && <span>Výskytů: {issue.occurrences}</span>}
                    {issue.penalty != null && <span>Váha: {issue.penalty}</span>}
                    {issue.recommendation && <span>{issue.recommendation}</span>}
                  </div>
                  {entryId && (
                    <Button
                      className="mt-2"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (issue.cycle_week_id) setWeekId(issue.cycle_week_id);
                        setInspectedId(entryId);
                        onLocate?.();
                      }}
                    >
                      Zobrazit hodinu
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-(--color-success)">Diagnostika nenašla žádné problémy.</p>
        )}
      </section>
      {onPrepare && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Opravit podklady rozvrhu</legend>
          <Button variant="outline" onClick={() => onPrepare("teaching")}>
            Opravit úvazky
          </Button>
          <Button variant="outline" onClick={() => onPrepare("calendar")}>
            Opravit kalendář
          </Button>
          <Button variant="outline" onClick={() => onPrepare("cycle")}>
            Opravit cyklus a bloky
          </Button>
          <Button variant="outline" onClick={() => onPrepare("setup")}>
            Opravit zvonění a nedostupnost
          </Button>
          <Button variant="outline" onClick={() => onPrepare("versions")}>
            Opravit rozmístění hodin
          </Button>
        </fieldset>
      )}
      {!assignments.length && (
        <p className="text-sm text-(--color-warning)">
          Plán zatím nemá žádné úvazky. Nejdřív připravte výuku v podkladech.
        </p>
      )}
      {remaining > 0 && (
        <p className="text-sm text-(--color-warning)">
          Ještě zbývá umístit {remaining} hodin podle zadaných úvazků.
        </p>
      )}
      {model.excess > 0 && (
        <p className="text-sm text-(--color-warning)">
          V návrhu je {model.excess} hodin nad zadané úvazky.
        </p>
      )}
      {unset > 0 && (
        <p className="text-sm text-(--color-warning)">
          {unset} přiřazení nemá nastavený počet hodin.
        </p>
      )}
      {conflicts.map(({ row, issues }) => (
        <button
          type="button"
          className="block w-full rounded-lg bg-(--color-destructive)/5 p-3 text-left text-sm"
          key={String(row.id)}
          onClick={() => {
            setInspectedId(String(row.id));
            onLocate?.();
          }}
        >
          <strong>
            {label(assignments.find((item) => item.id === row.teaching_assignment_id) ?? {})}
          </strong>
          <span className="mt-1 block text-(--color-destructive)">{issues.join(", ")}</span>
        </button>
      ))}
      {!model.week || !model.slots.length ? (
        <p className="text-sm text-(--color-warning)">
          Kontrola není připravená. Doplňte týdny cyklu a zvonění.
        </p>
      ) : !model.planning.membershipAvailable ||
        model.planning.loading ||
        model.planning.errors.length ? (
        <p className="text-sm text-(--color-warning)">
          Kontrola je neúplná. Překryvy skupin a vhodnost učeben nelze plně ověřit z dostupných
          podkladů.
        </p>
      ) : (
        !!assignments.length &&
        !conflicts.length && (
          <p className="text-sm text-(--color-success)">
            Bez kolizí v dostupných podkladech tohoto týdne.
          </p>
        )
      )}
    </Panel>
  );
}
