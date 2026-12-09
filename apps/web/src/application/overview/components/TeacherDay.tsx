import {
  AsyncList,
  Badge,
  BadgeGroup,
  ButtonLink,
  DateBadge,
  EmptyState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordRow,
  schoolDay,
  timeLabel,
  useTranslation as useModuleTranslation,
  ValueText,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { lessonPhase } from "../day";
import { useTeacherDay } from "../hooks/useTeacherDay";

export function TeacherDay() {
  useModuleTranslation("application");
  const {
    classbook: { journalHref },
  } = useOverviewApis();
  const {
    content,
    retryContent,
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
          title={moduleI18n.t("application:copy.teachingIsUnavailableForThisAccount")}
          description={moduleI18n.t("application:copy.availableAgendasAreInTheMainNavigation")}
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
              <ButtonLink href={`/app/timetable?den=${scheduleDay}`}>
                {moduleI18n.t("application:copy.fullTimetable2")}
              </ButtonLink>
            ) : undefined
          }
        />
        {((scheduleDay !== day && pages.length > 0) ||
          (read && lessons.isSuccess && (!can("timetable.read") || schedule.isSuccess))) && (
          <BadgeGroup>
            {scheduleDay !== day && (
              <DateBadge
                value={scheduleDay}
                label={moduleI18n.t("application:copy.teachingDate")}
              />
            )}
            {read && lessons.isSuccess && (!can("timetable.read") || schedule.isSuccess) && (
              <ValueText>
                {moduleI18n.t("application:copy.signedRecords")}
                {completed} {moduleI18n.t("application:copy.of")}
                {pages.length}
              </ValueText>
            )}
          </BadgeGroup>
        )}
        <AsyncList
          state={content}
          onRetry={retryContent}
          label={scheduleTitle}
          className="dashboard-list"
          getKey={(page) => page.key}
          empty={
            <EmptyState
              title={
                can("timetable.read")
                  ? moduleI18n.t("application:copy.youHaveNoLessonsScheduledToday")
                  : moduleI18n.t("application:copy.youHaveNoLessonRecordsToday")
              }
              description={
                can("timetable.read")
                  ? moduleI18n.t("application:copy.otherDaysAreInYourTimetable")
                  : undefined
              }
            />
          }
        >
          {(item) => {
            if (item.status === "loading") return <RecordRow pending />;
            const page = item.data;

            const subject = page.entry?.subject_id ?? page.lesson?.subject_id ?? "";
            const group = page.entry?.group_id ?? page.lesson?.group_id ?? "";
            const room = page.entry?.actual_room_id ?? page.lesson?.room_id;
            const end = page.entry?.ends_at ?? page.lesson?.ends_at ?? page.starts;
            return (
              <RecordRow
                title={
                  names.subjects?.[subject] ??
                  page.lesson?.subject_name ??
                  moduleI18n.t("application:copy.scheduledTeaching")
                }
                metadata={
                  <>
                    <Badge kind="time">
                      {timeLabel(page.starts)}–{timeLabel(end)}
                    </Badge>
                    {names.teaching_groups?.[group] && (
                      <Badge kind="group">{names.teaching_groups[group]}</Badge>
                    )}
                    {room && names.rooms?.[room] && <Badge kind="room">{names.rooms[room]}</Badge>}
                    {lessonPhase(page.starts, end, now) === "current" && (
                      <Badge kind="status" tone="info">
                        {moduleI18n.t("application:copy.inProgress")}
                      </Badge>
                    )}
                    {read && lessons.isSuccess && (
                      <Badge
                        kind="status"
                        tone={page.entry?.status === "signed" ? "success" : "neutral"}
                      >
                        {page.entry?.status === "signed"
                          ? moduleI18n.t("application:copy.signed")
                          : page.entry
                            ? moduleI18n.t("application:copy.draft")
                            : moduleI18n.t("application:copy.notRecorded")}
                      </Badge>
                    )}
                    {page.lesson?.change_type === "modified" && (
                      <Badge kind="status" tone="info">
                        {moduleI18n.t("application:copy.lessonChanged")}
                      </Badge>
                    )}
                  </>
                }
                actions={
                  journal && (
                    <ButtonLink
                      href={journalHref(page, scheduleDay)}
                      variant={
                        can("classbook.write") &&
                        lessons.isSuccess &&
                        page.entry?.status !== "signed" &&
                        lessonPhase(page.starts, end, now) === "current"
                          ? "primary"
                          : "secondary"
                      }
                    >
                      {page.entry?.status === "signed"
                        ? moduleI18n.t("application:copy.openRecord")
                        : can("classbook.write")
                          ? moduleI18n.t("application:copy.recordLesson")
                          : moduleI18n.t("application:copy.attendance")}
                    </ButtonLink>
                  )
                }
              >
                {page.entry?.topic && <p>{page.entry.topic}</p>}
              </RecordRow>
            );
          }}
        </AsyncList>
      </Panel>
      {journal && lessons.isSuccess && olderDrafts.length > 0 && (
        <Panel className="ui-stack">
          <PanelHeader
            title={moduleI18n.t("application:copy.incompleteRecords")}
            description={moduleI18n.t("application:copy.recordsToCompleteOldestFirst")}
          />
          <BadgeGroup>
            <ValueText tone="warning">
              {moduleI18n.t("application:copy.toComplete")}
              {olderDrafts.length}
            </ValueText>
          </BadgeGroup>
          <ul className="dashboard-list">
            {olderDrafts.slice(0, 5).map((entry) => (
              <li className="dashboard-row" key={entry.id}>
                <div className="dashboard-record">
                  <h3>
                    {names.subjects?.[entry.subject_id] ??
                      entry.topic ??
                      moduleI18n.t("application:copy.completeRecord")}
                  </h3>
                  <BadgeGroup>
                    <DateBadge
                      value={entry.starts_at}
                      label={moduleI18n.t("application:copy.teachingDate")}
                    />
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
                  {moduleI18n.t("application:copy.finishRecord")}
                </ButtonLink>
              </li>
            ))}
          </ul>
          <ButtonLink href="/app/classbook?view=lessons">
            {moduleI18n.t("application:copy.openLessonJournal")}
          </ButtonLink>
        </Panel>
      )}
    </div>
  );
}
