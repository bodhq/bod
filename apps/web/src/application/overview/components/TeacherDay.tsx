"use client";
import { DateBadge } from "@/core/time/DateBadge";
import { schoolDay, timeLabel } from "@/core/time/school";
import { ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { journalHref } from "@/modules/classbook/journal";

import { lessonPhase } from "../day";
import { useTeacherDay } from "../hooks/useTeacherDay";

export function TeacherDay() {
  const {
    day,
    now,
    can,
    schedule,
    lessons,
    names,
    pages,
    completed,
    olderDrafts,
    scheduleDay,
    scheduleTitle,
  } = useTeacherDay();
  const read = can("classbook.read");
  const journal = read && ["classbook.write", "classbook.manage", "attendance.mark"].some(can);
  if (!read && !can("timetable.read"))
    return (
      <Panel>
        <EmptyState
          title="Výuka pro tento účet není dostupná"
          description="Dostupné agendy najdete v hlavní navigaci."
        />
      </Panel>
    );
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={scheduleTitle}
          actions={
            can("timetable.read") ? (
              <ButtonLink href={`/app/timetable?den=${scheduleDay}`}>Celý rozvrh</ButtonLink>
            ) : undefined
          }
        />
        {((scheduleDay !== day && pages.length > 0) ||
          (read && lessons.isSuccess && (!can("timetable.read") || schedule.isSuccess))) && (
          <BadgeGroup>
            {scheduleDay !== day && <DateBadge value={scheduleDay} label="Datum výuky" />}
            {read && lessons.isSuccess && (!can("timetable.read") || schedule.isSuccess) && (
              <Badge>
                Podepsané zápisy {completed} z {pages.length}
              </Badge>
            )}
          </BadgeGroup>
        )}
        {can("timetable.read") && schedule.isError && (
          <ErrorState
            title="Rozvrh se nepodařilo načíst"
            error={schedule.error}
            onRetry={() => schedule.refetch()}
          />
        )}
        {read && lessons.isError && (
          <ErrorState
            title="Zápisy se nepodařilo načíst"
            error={lessons.error}
            onRetry={() => lessons.refetch()}
          />
        )}
        {(can("timetable.read") && schedule.isPending) || (read && lessons.isPending) ? (
          <LoadingState>Načítám výuku…</LoadingState>
        ) : !pages.length ? (
          !schedule.isError &&
          !lessons.isError && (
            <EmptyState
              title={
                can("timetable.read")
                  ? "Dnes nemáte naplánovanou výuku"
                  : "Dnes nemáte zapsané hodiny"
              }
              description={can("timetable.read") ? "Další dny najdete ve svém rozvrhu." : undefined}
            />
          )
        ) : (
          <ul className="dashboard-list" aria-label={scheduleTitle}>
            {pages.map((page) => {
              const subject = page.entry?.subject_id ?? page.lesson?.subject_id ?? "";
              const group = page.entry?.group_id ?? page.lesson?.group_id ?? "";
              const room = page.entry?.actual_room_id ?? page.lesson?.room_id;
              const end = page.entry?.ends_at ?? page.lesson?.ends_at ?? page.starts;
              return (
                <li key={page.key} className="dashboard-row">
                  <div className="dashboard-record">
                    <h3>
                      {names.subjects?.[subject] ??
                        page.lesson?.subject_name ??
                        "Výuka podle rozvrhu"}
                    </h3>
                    <BadgeGroup>
                      <Badge kind="time">
                        {timeLabel(page.starts)}–{timeLabel(end)}
                      </Badge>
                      {names.teaching_groups?.[group] && (
                        <Badge kind="group">{names.teaching_groups[group]}</Badge>
                      )}
                      {room && names.rooms?.[room] && (
                        <Badge kind="room">{names.rooms[room]}</Badge>
                      )}
                      {lessonPhase(page.starts, end, now) === "current" && (
                        <Badge tone="info">Právě probíhá</Badge>
                      )}
                      {read && lessons.isSuccess && (
                        <Badge tone={page.entry?.status === "signed" ? "success" : "neutral"}>
                          {page.entry?.status === "signed"
                            ? "Podepsáno"
                            : page.entry
                              ? "Rozepsáno"
                              : "Bez zápisu"}
                        </Badge>
                      )}
                      {page.lesson?.change_type === "modified" && (
                        <Badge tone="info">Změna výuky</Badge>
                      )}
                    </BadgeGroup>
                    {page.entry?.topic && <p>{page.entry.topic}</p>}
                  </div>
                  {journal && (
                    <ButtonLink
                      href={journalHref(page, scheduleDay)}
                      variant={
                        can("classbook.write") &&
                        lessons.isSuccess &&
                        page.entry?.status !== "signed" &&
                        lessonPhase(page.starts, end, now) === "current"
                          ? "default"
                          : "outline"
                      }
                    >
                      {page.entry?.status === "signed"
                        ? "Otevřít zápis"
                        : can("classbook.write")
                          ? "Zapsat hodinu"
                          : "Docházka"}
                    </ButtonLink>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {journal && lessons.isSuccess && olderDrafts.length > 0 && (
        <Panel className="ui-stack">
          <PanelHeader
            title="Nedokončené zápisy"
            description="Zápisy k doplnění, od nejstaršího."
          />
          <BadgeGroup>
            <Badge tone="warning">K doplnění {olderDrafts.length}</Badge>
          </BadgeGroup>
          <ul className="dashboard-list">
            {olderDrafts.slice(0, 5).map((entry) => (
              <li className="dashboard-row" key={entry.id}>
                <div className="dashboard-record">
                  <h3>{names.subjects?.[entry.subject_id] ?? entry.topic ?? "Doplnit zápis"}</h3>
                  <BadgeGroup>
                    <DateBadge value={entry.starts_at} label="Datum výuky" />
                    <Badge kind="time">{timeLabel(entry.starts_at)}</Badge>
                    {names.teaching_groups?.[entry.group_id] && (
                      <Badge kind="group">{names.teaching_groups[entry.group_id]}</Badge>
                    )}
                  </BadgeGroup>
                  {entry.topic && <p>{entry.topic}</p>}
                </div>
                <ButtonLink
                  href={journalHref(
                    { key: entry.id, starts: entry.starts_at, entry },
                    schoolDay(entry.starts_at),
                  )}
                >
                  Dokončit zápis
                </ButtonLink>
              </li>
            ))}
          </ul>
          <ButtonLink href="/app/classbook?view=lessons">Otevřít deník výuky</ButtonLink>
        </Panel>
      )}
    </div>
  );
}
