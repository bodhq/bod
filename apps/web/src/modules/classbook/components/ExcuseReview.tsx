"use client";

import { Button } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { FormActions } from "@/core/ui/forms/FormActions";
import { Textarea } from "@/core/ui/forms/Textarea";
import { Dialog } from "@/core/ui/overlays/Dialog";

import { useExcuseReview } from "../hooks/useExcuseReview";
import { ExcuseHourList } from "./ExcuseHourList";
import { ExcuseSummary } from "./ExcuseSummary";

export function ExcuseReview({ id, onClose }: { id: string; onClose: () => void }) {
  const model = useExcuseReview(id, onClose);
  const { query, selected, available, decide, outcome } = model;
  return (
    <Dialog
      open
      title="Vyřízení omluvenky"
      onClose={model.close}
      busy={decide.isPending}
      initialFocus="title"
      cancelLabel="Zavřít"
      showCancel
    >
      {query.isPending ? (
        <LoadingState>Načítám žádost…</LoadingState>
      ) : query.isError ? (
        <ErrorState
          title="Žádost se nepodařilo načíst"
          error={query.error}
          onRetry={() => query.refetch()}
        />
      ) : (
        <form
          className="ui-stack excuse-detail"
          onSubmit={(event) => {
            event.preventDefault();
            model.submit();
          }}
        >
          <ExcuseSummary request={query.data}>
            <Badge>K rozhodnutí: {available.length} hod.</Badge>
          </ExcuseSummary>
          <section className="excuse-section">
            <h3 className="font-semibold">Hodiny v žádosti</h3>
            {available.length > 0 && (
              <div className="excuse-actions">
                <Button
                  variant="outline"
                  disabled={decide.isPending || query.isFetching}
                  onClick={() =>
                    model.setSelected(available.map((item) => item.item.attendance_record_id))
                  }
                >
                  Vybrat všechny k vyřízení
                </Button>
                {selected.length > 0 && (
                  <Button
                    variant="ghost"
                    disabled={decide.isPending}
                    onClick={() => model.setSelected([])}
                  >
                    Zrušit výběr
                  </Button>
                )}
              </div>
            )}
            <ExcuseHourList
              items={query.data.items}
              status={query.data.status}
              selected={selected}
              onSelectionChange={model.setSelected}
              disabled={decide.isPending || query.isFetching}
            />
          </section>
          {decide.isPending && (
            <p role="status">
              Ukládám rozhodnutí: {model.progress.completed} z {model.progress.total} hodin.
            </p>
          )}
          {outcome && (
            <p role="status">
              Potvrzeno uložení {outcome.saved.length} z {outcome.requested} rozhodnutí.
              {outcome.error
                ? " Uložení zbývajících hodin se nepodařilo potvrdit. Obnovte jejich stav. Výběr i poznámka zůstaly zachované."
                : ""}
            </p>
          )}
          {outcome?.error != null && (
            <ErrorState
              title="Vyřizování se zastavilo"
              error={outcome.error}
              action={
                <Button variant="outline" onClick={() => query.refetch()}>
                  Obnovit stav hodin
                </Button>
              }
            />
          )}
          {model.alreadyExcused && (
            <ErrorState
              title="Některá vybraná absence je již omluvená"
              message="Zrušte její výběr. Pokud se jedná o duplicitní žádost, můžete ji zamítnout s vysvětlením."
            />
          )}
          {model.invalid && (
            <ErrorState
              title="Stav vybraných hodin se změnil"
              message="Zrušte výběr a znovu vyberte hodiny, které je ještě možné vyřídit. Již uložené rozhodnutí se neopakuje."
            />
          )}
          {available.length > 0 ? (
            <section className="excuse-section">
              <h3 className="font-semibold">Rozhodnutí o vybraných hodinách</h3>
              <BadgeGroup>
                <Badge>Vybrané hodiny: {model.chosen.length}</Badge>
              </BadgeGroup>
              <ChoiceGroup
                label="Rozhodnutí o omluvení"
                value={model.decision}
                onChange={model.setDecision}
                disabled={decide.isPending}
                options={[
                  { value: "approved", label: "Omluvit" },
                  { value: "rejected", label: "Zamítnout", tone: "danger" },
                ]}
              />
              <Textarea
                label={
                  model.decision === "rejected"
                    ? "Důvod zamítnutí"
                    : "Poznámka pro žáka a rodiče (nepovinná)"
                }
                description="Text se uloží ke každé vybrané hodině a uvidí ho žák i rodič."
                value={model.note}
                onChange={(event) => model.setNote(event.target.value)}
                maxLength={10000}
                required={model.decision === "rejected"}
                disabled={decide.isPending}
              />
              <FormActions
                submitLabel={
                  model.decision === "approved"
                    ? "Omluvit vybrané hodiny"
                    : "Zamítnout vybrané hodiny"
                }
                pending={decide.isPending}
                disabled={
                  !model.chosen.length ||
                  model.invalid ||
                  model.alreadyExcused ||
                  query.isFetching ||
                  (model.decision === "rejected" && !model.note.trim())
                }
              />
            </section>
          ) : (
            <p role="status">V této žádosti nemáte žádné další hodiny k vyřízení.</p>
          )}
        </form>
      )}
    </Dialog>
  );
}
