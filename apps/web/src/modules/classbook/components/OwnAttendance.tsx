"use client";

import { Button, ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { FormActions } from "@/core/ui/forms/FormActions";
import { Textarea } from "@/core/ui/forms/Textarea";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { Dialog } from "@/core/ui/overlays/Dialog";

import { useOwnAttendance } from "../hooks/useOwnAttendance";
import { AttendanceLessonSummary } from "./AttendanceLessonSummary";
import { AttendancePeriodFields } from "./AttendancePeriodFields";
import { AttendanceRecordRow } from "./AttendanceRecordRow";

export function OwnAttendance({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const attendance = useOwnAttendance(onDirtyChange);
  const {
    can,
    student,
    studentName,
    rangeError,
    selected,
    setSelected,
    reason,
    setReason,
    query,
    records,
    visible,
    eligible,
    chosen,
    invalidSelection,
    send,
    sentCount,
    sentRequest,
  } = attendance;
  const canRequest = can("attendance.request");
  return (
    <section className="ui-stack">
      <Panel as="div" className="personal-attendance-filters">
        <PanelHeader
          title="Omlouvání absence"
          description="Vyberte hodiny, doplňte důvod a odešlete žádost třídnímu učiteli."
        />
        <div className="classbook-filter-bar">
          <AttendancePeriodFields attendance={attendance} disabled={send.isPending} />
          <div className="personal-attendance-tools">
            {canRequest && eligible.length > 0 && (
              <Button
                variant="outline"
                disabled={send.isPending}
                onClick={() => setSelected(eligible.slice(0, 100).map((record) => record.id))}
              >
                {eligible.length > 100 ? "Vybrat prvních 100 k omluvení" : "Vybrat vše k omluvení"}
              </Button>
            )}
          </div>
        </div>
      </Panel>
      {sentCount > 0 && sentRequest && (
        <Panel as="section" className="ui-stack" role="status">
          <PanelHeader
            title="Žádost byla odeslána"
            description="Docházka se změní až po rozhodnutí třídního učitele."
          />
          <BadgeGroup>
            <Badge tone="info">Čeká na vyřízení</Badge>
            <Badge>Počet hodin {sentCount}</Badge>
            {studentName && <Badge>{studentName}</Badge>}
          </BadgeGroup>
          <ButtonLink
            href={`/app/classbook?view=excuses&request=${encodeURIComponent(sentRequest)}&student=${encodeURIComponent(student)}`}
            variant="outline"
          >
            Zobrazit žádost a rozhodnutí
          </ButtonLink>
        </Panel>
      )}
      {rangeError || !student ? null : query.isLoading ? (
        <LoadingState>Načítám docházku…</LoadingState>
      ) : query.isError ? (
        <ErrorState
          title="Docházku se nepodařilo načíst"
          error={query.error}
          onRetry={() => query.refetch()}
        />
      ) : !records.length ? (
        <EmptyState
          title="V tomto období není zapsaná docházka"
          description="Zobrazují se pouze hodiny s podepsaným zápisem. Můžete zvolit jiné období."
        />
      ) : (
        <>
          {!canRequest && (
            <Panel>
              <p>
                Docházku můžete prohlížet. Pro podání žádosti o omluvení potřebuje vaše aktivní role
                oprávnění k žádostem o omluvení.
              </p>
            </Panel>
          )}
          {!visible.length ? (
            <EmptyState
              title="Nemáte další hodiny k omluvení"
              description="V tomto období nejsou další hodiny, které můžete přidat do nové žádosti. Odeslané žádosti a jejich stav najdete v záložce Moje omluvenky."
            />
          ) : (
            <Panel
              as="ul"
              padded={false}
              className="personal-attendance-list"
              data-selection-enabled={canRequest}
              aria-label="Hodiny k omluvení"
            >
              {visible.map((record) => (
                <AttendanceRecordRow
                  key={record.id}
                  record={record}
                  checked={selected.includes(record.id)}
                  selectionEnabled={canRequest}
                  busy={send.isPending}
                  selectionLimitReached={selected.length >= 100}
                  onCheckedChange={(checked) =>
                    setSelected(
                      checked
                        ? [...selected, record.id]
                        : selected.filter((id) => id !== record.id),
                    )
                  }
                />
              ))}
            </Panel>
          )}
          {canRequest && selected.length > 0 && (
            <Panel as="div" className="personal-attendance-selection">
              <p>
                Vybráno: <strong>{selected.length}</strong> (nejvýše 100)
              </p>
              <Button variant="ghost" disabled={send.isPending} onClick={() => setSelected([])}>
                Zrušit výběr
              </Button>
              <Button
                disabled={
                  send.isPending || invalidSelection || selected.length > 100 || query.isFetching
                }
                onClick={attendance.openDialog}
              >
                Pokračovat k žádosti
              </Button>
              {invalidSelection && (
                <p role="alert">Stav některých vybraných absencí se změnil. Zkontrolujte výběr.</p>
              )}
            </Panel>
          )}
        </>
      )}
      <Dialog
        open={attendance.dialogOpen}
        onClose={attendance.closeDialog}
        busy={send.isPending}
        title="Žádost o omluvení absence"
        description="Zkontrolujte vybrané hodiny a napište společný důvod. Odesláním žádosti se absence ještě neomlouvá."
      >
        <form
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            attendance.submit();
          }}
        >
          <BadgeGroup>
            <Badge>Vybrané hodiny: {chosen.length}</Badge>
            {studentName && <Badge>{studentName}</Badge>}
          </BadgeGroup>
          <ul className="excuse-hour-list" aria-label="Hodiny vybrané k omluvení">
            {chosen.map((record) => (
              <li className="excuse-hour-row" key={record.id}>
                <AttendanceLessonSummary record={record} showStatus />
              </li>
            ))}
          </ul>
          <Textarea
            label="Důvod omluvení"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={10000}
            disabled={send.isPending}
          />
          {send.isError && <ErrorState title="Žádost se nepodařilo odeslat" error={send.error} />}
          {invalidSelection && (
            <p role="alert">
              Některou z vybraných hodin již nelze odeslat, například kvůli jiné čekající žádosti.
              Vraťte se k výběru a zkontrolujte hodiny. Rozepsaný důvod zůstane zachovaný.
            </p>
          )}
          <FormActions
            submitLabel="Odeslat žádost"
            cancelLabel="Zpět k výběru"
            onCancel={attendance.closeDialog}
            pending={send.isPending}
            disabled={
              !chosen.length ||
              invalidSelection ||
              query.isFetching ||
              !reason.trim() ||
              chosen.length > 100
            }
          />
        </form>
      </Dialog>
    </section>
  );
}
