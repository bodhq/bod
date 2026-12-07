import {
  Button,
  ChoiceGroup,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RowActions,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { ChildPicker } from "@bod/school";

import { useOwnExcuses } from "../hooks/useOwnExcuses";
import { ExcuseDetails } from "./ExcuseDetails";
import { ExcuseRequestLoading, ExcuseRequestRow } from "./ExcuseRequestRow";

export function OwnExcuses() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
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
    canWithdraw,
    requests,
    name,
  } = useOwnExcuses();
  const [, setView] = useQueryValue("view");
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          title={t("excuses.title")}
          description={t("excuses.historyDescription")}
          actions={
            can("classbook.read") ? (
              <Button onClick={() => setView("attendance", { student, request: "" })}>
                {t("excuses.newTitle")}
              </Button>
            ) : undefined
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
        {withdraw.isError && (
          <ErrorState title="Žádost se nepodařilo stáhnout" error={withdraw.error} />
        )}
        {query.isPending ? (
          <LoadingState
            placeholder={
              <ul className="ui-plain-list">
                <ExcuseRequestLoading reasonAsTitle />
                <ExcuseRequestLoading reasonAsTitle />
                <ExcuseRequestLoading reasonAsTitle />
              </ul>
            }
          />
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
                : t("excuses.emptyDescription")
            }
            action={
              query.data.length && status ? (
                <Button variant="secondary" onClick={() => setStatus("")}>
                  Zobrazit všechny stavy
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="ui-plain-list" aria-label="Moje žádosti o omluvení">
            {requests.map((item) => (
              <ExcuseRequestRow
                key={item.id}
                request={item}
                studentName={name(item.student_id)}
                reasonAsTitle
                showStudent={parent}
                actions={
                  <RowActions
                    label={item.reason}
                    primary={{ label: "Detail žádosti", onClick: () => setDetail(item.id) }}
                    actions={
                      canWithdraw(item)
                        ? [
                            {
                              label: "Stáhnout žádost",
                              tone: "danger",
                              disabled: withdraw.isPending,
                              isLoading: withdraw.isPending && withdraw.variables === item.id,
                              onClick: () =>
                                confirm({
                                  title: "Stáhnout žádost?",
                                  description:
                                    "Žádost se uzavře bez dalšího rozhodování. Dosavadní rozhodnutí zůstanou v historii.",
                                  confirmLabel: "Stáhnout žádost",
                                  destructive: true,
                                  onConfirm: () => withdraw.mutateAsync(item.id),
                                }),
                            },
                          ]
                        : []
                    }
                  />
                }
              />
            ))}
          </ul>
        )}
      </Panel>
      <Dialog
        open={!!detail}
        onClose={() => setDetail("")}
        title={t("excuses.detailsTitle")}
        initialFocus="title"
        cancelLabel="Zavřít"
        showCancel
      >
        {detail && <ExcuseDetails id={detail} />}
      </Dialog>
    </section>
  );
}
