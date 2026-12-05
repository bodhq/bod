"use client";
import type { LessonStudent, ScheduleLesson } from "@bod/api-client/types.gen";

import { useId, useState } from "react";

import { valueLabels } from "@/core/records/format";
import { DateBadge } from "@/core/time/DateBadge";
import { dateLabel, timeLabel as lessonTime } from "@/core/time/school";
import { Button, ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { excuseStates } from "@/modules/classbook/attendance";
import { journalHref } from "@/modules/classbook/journal";

import { useScheduleLessonDetail } from "../hooks/useScheduleLessonDetail";

function StudentAttendance({
  person,
  pending,
  showName,
}: {
  person: LessonStudent;
  pending: boolean;
  showName: boolean;
}) {
  const record = person.attendance;
  const excuse = excuseStates[record?.is_excused ? "excused" : pending ? "pending" : "unresolved"];
  return (
    <li className="timetable-detail-attendance">
      {showName && <h4 className="font-semibold">{person.name}</h4>}
      <BadgeGroup>
        <Badge tone={record?.status === "present" ? "success" : record ? "warning" : "neutral"}>
          {record ? valueLabels[record.status] : "Docházka zatím nezapsána"}
        </Badge>
        {record?.status === "late" && record.late_minutes != null && (
          <Badge kind="time">Zpoždění {record.late_minutes} min</Badge>
        )}
        {record && record.status !== "present" && record.missed_minutes != null && (
          <Badge kind="time">Absence {record.missed_minutes} min</Badge>
        )}
        {record && record.status !== "present" && <Badge tone={excuse.tone}>{excuse.label}</Badge>}
        {record?.excused_at && (
          <Badge kind="date" title={dateLabel(record.excused_at, true)}>
            Omluveno {dateLabel(record.excused_at)}
          </Badge>
        )}
        {record && (
          <Badge kind="date" title={dateLabel(record.recorded_at, true)}>
            Zapsáno {dateLabel(record.recorded_at)}
          </Badge>
        )}
      </BadgeGroup>
      {record?.note && (
        <div className="timetable-detail-note">
          <p className="ui-eyebrow">Poznámka k docházce</p>
          <p className="whitespace-pre-wrap">{record.note}</p>
        </div>
      )}
      {record?.excuse_reason && (
        <div className="timetable-detail-note">
          <p className="ui-eyebrow">Důvod omluvení</p>
          <p className="whitespace-pre-wrap">{record.excuse_reason}</p>
        </div>
      )}
    </li>
  );
}

export function ScheduledLessonDetail({
  lesson,
  student,
  schedule,
}: {
  lesson: ScheduleLesson;
  student: string;
  schedule: ScheduleLesson[];
}) {
  const model = useScheduleLessonDetail(lesson, student, schedule);
  const { recorded, participants, summary } = model;
  const [rosterOpen, setRosterOpen] = useState(false);
  const rosterId = useId();
  const journalAction = model.canWrite ? (
    <ButtonLink
      href={journalHref(
        { key: lesson.timetable_entry_id, starts: lesson.starts_at, entry: recorded, lesson },
        model.day,
      )}
      variant="default"
    >
      {recorded ? "Otevřít zápis" : "Zapsat hodinu"}
    </ButtonLink>
  ) : undefined;
  const roster = (
    <ul className="timetable-detail-roster">
      {participants.map((person) => (
        <StudentAttendance
          key={person.student_id}
          person={person}
          showName={!model.personal || participants.length > 1}
          pending={!!person.attendance && !!model.excuses.data?.includes(person.attendance.id)}
        />
      ))}
    </ul>
  );
  return (
    <div className="timetable-lesson-detail">
      <BadgeGroup>
        <DateBadge value={lesson.starts_at} label="Datum výuky" />
        <Badge kind="time">
          {lessonTime(lesson.starts_at)}–{lessonTime(lesson.ends_at)}
        </Badge>
        <Badge kind="group">{lesson.group_name}</Badge>
        <Badge kind="room">{lesson.room_code ?? lesson.room_name ?? "Učebna neurčena"}</Badge>
        <Badge kind="person">{lesson.teacher_name}</Badge>
        {lesson.change_type === "cancelled" && <Badge tone="warning">Zrušená výuka</Badge>}
        {lesson.change_type === "modified" && <Badge tone="info">Změna výuky</Badge>}
        {recorded && (
          <Badge
            tone={recorded.status === "signed" ? "success" : "neutral"}
            title={
              recorded.signed_at ? `Podepsáno: ${dateLabel(recorded.signed_at, true)}` : undefined
            }
          >
            {recorded.status === "signed"
              ? recorded.signed_at
                ? `Podepsáno ${dateLabel(recorded.signed_at)}`
                : "Podepsaný zápis"
              : "Rozepsaný zápis"}
          </Badge>
        )}
      </BadgeGroup>
      <div className="timetable-detail-body">
        {(model.changes.length > 0 ||
          lesson.unresolved_reasons.length > 0 ||
          lesson.change_type === "modified") && (
          <Panel padded={false} className="ui-stack">
            <PanelHeader title="Změny výuky" level="h3" />
            {model.changes.length > 0 && (
              <dl className="timetable-detail-changes">
                {model.changes.map((change) => (
                  <div key={change.label}>
                    <dt className="ui-eyebrow">{change.label}</dt>
                    <dd>
                      <BadgeGroup>
                        <Badge>Původně: {change.before}</Badge>
                        <Badge tone="info">Nyní: {change.after}</Badge>
                      </BadgeGroup>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {!model.changes.length && lesson.change_type === "modified" && (
              <p>Hodina byla upravena oproti původnímu rozvrhu.</p>
            )}
            {lesson.unresolved_reasons.map((reason) => (
              <p key={reason}>
                {reason === "teacher_unavailable"
                  ? "Vyučující není dostupný. Zastupování ještě není vyřešené."
                  : "Učebna není dostupná. Náhradní prostor ještě není vyřešený."}
              </p>
            ))}
          </Panel>
        )}
        {!model.canRead ? (
          <EmptyState title="Zápis a docházka nejsou pro tento účet dostupné" />
        ) : model.loading ? (
          <LoadingState>Načítám zápis a docházku…</LoadingState>
        ) : model.error ? (
          <ErrorState
            title="Zápis a docházku se nepodařilo načíst"
            error={model.error}
            onRetry={model.retry}
          />
        ) : (
          <>
            <Panel padded={false} className="ui-stack">
              <PanelHeader title="Probraná látka" level="h3" actions={journalAction} />
              {recorded?.topic ? (
                <p className="whitespace-pre-wrap">{recorded.topic}</p>
              ) : (
                <p className="panel-description">
                  {model.personal
                    ? "Probraná látka zatím není zveřejněná."
                    : "Probraná látka zatím není zapsaná."}
                </p>
              )}
              {recorded?.note && (
                <div className="timetable-detail-note">
                  <h4 className="ui-eyebrow">Interní poznámka k hodině</h4>
                  <p className="whitespace-pre-wrap">{recorded.note}</p>
                </div>
              )}
            </Panel>
            <Panel padded={false} className="ui-stack">
              <PanelHeader
                title={model.personal ? "Docházka" : "Docházka žáků"}
                level="h3"
                actions={
                  model.personal ? (
                    <ButtonLink
                      href={`/app/classbook?view=attendance${student ? `&student=${encodeURIComponent(student)}` : ""}`}
                    >
                      Absence a omluvenky
                    </ButtonLink>
                  ) : undefined
                }
              />
              {!recorded ? (
                <p className="panel-description">
                  {model.personal
                    ? "Docházka zatím není zapsaná. Chybějící záznam neznamená absenci."
                    : "K hodině zatím není zapsaná docházka."}
                </p>
              ) : !participants.length ? (
                <p className="panel-description">
                  Pro tento výběr nejsou dostupní účastníci hodiny.
                </p>
              ) : model.personal ? (
                roster
              ) : (
                <>
                  <BadgeGroup>
                    <Badge tone="success">Přítomni {summary.present}</Badge>
                    {summary.absent > 0 && <Badge tone="warning">Chyběli {summary.absent}</Badge>}
                    {summary.late > 0 && <Badge>Pozdní příchod {summary.late}</Badge>}
                    {summary.released > 0 && <Badge>Dřívější odchod {summary.released}</Badge>}
                    {summary.missing > 0 && <Badge>Nezapsáno {summary.missing}</Badge>}
                  </BadgeGroup>
                  <div className="timetable-detail-roster-toggle">
                    <Button
                      variant="outline"
                      aria-expanded={rosterOpen}
                      aria-controls={rosterId}
                      onClick={() => setRosterOpen(!rosterOpen)}
                    >
                      {rosterOpen
                        ? "Skrýt seznam žáků"
                        : `Docházka jednotlivých žáků (${participants.length})`}
                    </Button>
                  </div>
                  <div id={rosterId} hidden={!rosterOpen}>
                    {roster}
                  </div>
                </>
              )}
              {model.excuses.isFetching && <LoadingState>Ověřuji stav omluvenek…</LoadingState>}
              {model.excuses.isError && (
                <ErrorState
                  title="Stav žádostí o omluvení se nepodařilo ověřit"
                  error={model.excuses.error}
                  onRetry={() => model.excuses.refetch()}
                />
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
