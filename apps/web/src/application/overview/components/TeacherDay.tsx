import type { ReactNode } from "react";

import {
  ButtonLink,
  DateText,
  NavigationLink,
  Panel,
  PanelHeader,
  SectionLink,
  schoolDay,
  useTranslation,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { lessonPhase } from "../day";
import { useTeacherDay } from "../hooks/useTeacherDay";
import { OverviewColumns } from "../views/OverviewLayout";
import { DaySchedule } from "./DaySchedule";
import { OverviewLink, OverviewList } from "./OverviewList";

export function TeacherDay({ side }: { side?: ReactNode }) {
  const { t } = useTranslation("overview");
  const { classbook } = useOverviewApis();
  const {
    content,
    retryContent,
    day,
    now,
    can,
    timetableEnabled,
    journalEnabled,
    lessons,
    names,
    pages,
    completed,
    olderDrafts,
    scheduleDay,
    scheduleTitle,
  } = useTeacherDay();
  const journalHref = classbook?.journalHref;
  const canWrite = can("classbook.write");
  const journalActions =
    journalEnabled && ["classbook.write", "classbook.manage", "attendance.mark"].some(can);
  const state =
    content.status !== "ready"
      ? content
      : {
          ...content,
          data: content.data.map((page) => {
            const entry = page.entry;
            const lesson = page.lesson;
            const subject = entry?.subject_id ?? lesson?.subject_id;
            const group = entry?.group_id ?? lesson?.group_id;
            const room = entry?.actual_room_id ?? lesson?.room_id;
            const ends = entry?.ends_at ?? lesson?.ends_at ?? page.starts;
            const phase = lessonPhase(page.starts, ends, now);
            const recordStatus =
              !journalEnabled || !lessons.isSuccess || (!entry && phase === "upcoming")
                ? undefined
                : entry?.status === "signed"
                  ? ("signed" as const)
                  : entry
                    ? ("draft" as const)
                    : ("missing" as const);
            const actionLabel = t(
              recordStatus === "signed"
                ? "day.openRecord"
                : canWrite
                  ? "day.writeRecord"
                  : "attendance.title",
            );
            const canWriteRecord = canWrite && phase === "current" && recordStatus !== "signed";
            const Action = canWriteRecord ? ButtonLink : NavigationLink;
            const action =
              journalActions && journalHref && (entry || phase !== "upcoming") ? (
                <Action key={page.key} href={journalHref(page, scheduleDay)}>
                  {actionLabel}
                </Action>
              ) : null;
            return {
              id: page.key,
              title:
                lesson?.subject_name ?? (subject && names.subjects?.[subject]) ?? t("day.lesson"),
              starts: page.starts,
              ends,
              room: (room && names.rooms?.[room]) ?? lesson?.room_code ?? lesson?.room_name,
              person: lesson?.group_name ?? (group && names.teaching_groups?.[group]),
              changed: lesson?.change_type === "modified",
              recordStatus,
              action,
            };
          }),
        };
  const drafts =
    journalActions && journalHref && olderDrafts.length > 0 ? (
      <Panel className="ui-stack" data-compact>
        <PanelHeader
          title={t("tasks.lessons")}
          actionLayout="inline"
          actions={
            <SectionLink href="/app/classbook?view=lessons">{t("tasks.journal")}</SectionLink>
          }
        />
        <OverviewList>
          {olderDrafts.slice(0, 3).map((entry) => (
            <OverviewLink
              key={entry.id}
              title={
                names.subjects?.[entry.subject_id] ?? entry.subject_name ?? t("tasks.missingTopic")
              }
              detail={
                <>
                  <DateText value={entry.starts_at} includeTime />
                  {entry.group_name && <span>{entry.group_name}</span>}
                </>
              }
              label={t("tasks.openLesson")}
              href={journalHref(
                { key: entry.id, entry, starts: entry.starts_at },
                schoolDay(entry.starts_at),
              )}
            />
          ))}
        </OverviewList>
      </Panel>
    ) : null;
  return (
    <OverviewColumns
      main={
        <>
          <DaySchedule
            title={scheduleTitle}
            day={scheduleDay}
            now={now}
            state={state}
            retry={retryContent}
            summary={
              scheduleDay === day && lessons.isSuccess && state.status === "ready" && pages.length
                ? t("day.signedCount", { count: completed, total: pages.length })
                : undefined
            }
            actions={
              timetableEnabled ? (
                <SectionLink href={`/app/timetable?den=${scheduleDay}`}>
                  {t("day.timetable")}
                </SectionLink>
              ) : (
                <SectionLink href="/app/classbook?view=lessons">{t("tasks.journal")}</SectionLink>
              )
            }
          />
          {drafts}
        </>
      }
      side={side}
    />
  );
}
