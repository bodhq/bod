import type { LessonStudent, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  DateBadge,
  DetailList,
  DetailSection,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  valueLabels,
} from "@bod/core";
import { ScheduleLessonSummary } from "@bod/timetable";
import { useId, useState } from "react";

import { excuseStates } from "../attendance";
import { useScheduleLessonDetail } from "../hooks/useScheduleLessonDetail";
import { journalHref } from "../journal";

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
  const excuse =
    excuseStates[
      record?.is_excused
        ? "excused"
        : pending
          ? "pending"
          : record?.unexcused_at
            ? "unexcused"
            : "unresolved"
    ];
  return (
    <li className="lesson-attendance-item">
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
      <DetailList
        items={[
          ...(record?.note
            ? [{ key: "note", label: "Poznámka k docházce", value: record.note }]
            : []),
          ...(record?.excuse_reason
            ? [{ key: "reason", label: "Důvod omluvení", value: record.excuse_reason }]
            : []),
        ]}
      />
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
      variant="primary"
    >
      {recorded ? "Otevřít zápis" : "Zapsat hodinu"}
    </ButtonLink>
  ) : undefined;
  const roster = (
    <ul className="lesson-detail-roster">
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
    <div className="ui-stack">
      <ScheduleLessonSummary
        lesson={lesson}
        status={
          recorded && (
            <>
              <Badge
                tone={recorded.status === "signed" ? "success" : "neutral"}
                title={
                  recorded.signed_at
                    ? `Podepsáno: ${dateLabel(recorded.signed_at, true)}`
                    : undefined
                }
              >
                {recorded.status === "signed" ? "Podepsaný zápis" : "Rozepsaný zápis"}
              </Badge>
              {recorded.signed_at && <DateBadge value={recorded.signed_at} label="Podepsáno" />}
            </>
          )
        }
      />
      {(model.changes.length > 0 ||
        lesson.unresolved_reasons.length > 0 ||
        lesson.change_type === "modified") && (
        <DetailSection title="Změny výuky">
          {model.changes.length > 0 && (
            <DetailList
              items={model.changes.map((change) => ({
                key: change.label,
                label: change.label,
                value: (
                  <div className="ui-stack">
                    <BadgeGroup>
                      <Badge variant="plain">Původně: {change.before}</Badge>
                      <Badge variant="plain" tone="info">
                        Nyní: {change.after}
                      </Badge>
                    </BadgeGroup>
                  </div>
                ),
              }))}
            />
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
        </DetailSection>
      )}
      {!model.canRead ? (
        <EmptyState title="Zápis a docházka nejsou pro tento účet dostupné" />
      ) : model.loading ? (
        <LoadingState layout="detail">Načítám zápis a docházku…</LoadingState>
      ) : model.error ? (
        <ErrorState
          title="Zápis a docházku se nepodařilo načíst"
          error={model.error}
          onRetry={model.retry}
        />
      ) : (
        <>
          <DetailSection title="Probraná látka" actions={journalAction}>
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
              <DetailList
                items={[{ key: "note", label: "Interní poznámka k hodině", value: recorded.note }]}
              />
            )}
          </DetailSection>
          <DetailSection
            title={model.personal ? "Docházka" : "Docházka žáků"}
            actions={
              model.personal ? (
                <ButtonLink
                  href={`/app/classbook?view=attendance${student ? `&student=${encodeURIComponent(student)}` : ""}`}
                >
                  Absence a omluvenky
                </ButtonLink>
              ) : undefined
            }
          >
            {!recorded ? (
              <p className="panel-description">
                {model.personal
                  ? "Docházka zatím není zapsaná. Chybějící záznam neznamená absenci."
                  : "K hodině zatím není zapsaná docházka."}
              </p>
            ) : !participants.length ? (
              <p className="panel-description">Pro tento výběr nejsou dostupní účastníci hodiny.</p>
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
                <div className="ui-detail-section-actions">
                  <Button
                    variant="secondary"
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
            {model.excuses.isFetching && <p role="status">Ověřuji stav omluvenek…</p>}
            {model.excuses.isError && (
              <ErrorState
                title="Stav žádostí o omluvení se nepodařilo ověřit"
                error={model.excuses.error}
                onRetry={() => model.excuses.refetch()}
              />
            )}
          </DetailSection>
        </>
      )}
    </div>
  );
}
