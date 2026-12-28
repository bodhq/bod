import type { ReactNode } from "react";
import type { OverviewModel } from "../hooks/useOverview";

import { ButtonLink, NavigationLink, SectionLink, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useOverviewApis } from "../api";
import { lessonPhase } from "../day";
import { useTeacherDay } from "../hooks/useTeacherDay";
import { OverviewColumns } from "../views/OverviewLayout";
import { DaySchedule } from "./DaySchedule";
import { JournalPanel } from "./JournalPanel";
import { SignedProgress } from "./SignedProgress";

export function TeacherDay({
  side,
  display,
}: {
  side?: ReactNode;
  display: Pick<OverviewModel, "day" | "records">;
}) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { classbook, timetable } = useOverviewApis();
  const {
    content,
    retryContent,
    day,
    now,
    can,
    timetableEnabled,
    timetableHref,
    schedule,
    journalEnabled,
    lessons,
    names,
    total,
    issue,
    completed,
    entriesById,
    records,
    scheduleDay,
    scheduleTitle,
    week,
  } = useTeacherDay(display.day);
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
            const summary = entry && entriesById.get(entry.id);
            const lesson = page.lesson;
            const extra = page.extra;
            const subject = entry?.subject_id ?? lesson?.subject_id;
            const group = entry?.group_id ?? lesson?.group_id;
            const room = entry?.actual_room_id ?? lesson?.room_id;
            const ends = entry?.ends_at ?? lesson?.ends_at ?? extra?.ends_at ?? page.starts;
            const phase = lessonPhase(page.starts, ends, now);
            const recordStatus =
              !journalEnabled || !lessons.isSuccess || (!entry && (extra || phase === "upcoming"))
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
              journalActions && journalHref && (entry || (lesson && phase !== "upcoming")) ? (
                <Action key={page.key} href={journalHref(page, scheduleDay)}>
                  {actionLabel}
                </Action>
              ) : null;
            return {
              id: page.key,
              source: timetableEnabled ? lesson : undefined,
              title:
                summary?.subject_name ||
                lesson?.subject_name ||
                extra?.subject_name ||
                (subject && names.subjects?.[subject]) ||
                t("day.lesson"),
              starts: page.starts,
              ends,
              room:
                (room && room === lesson?.room_id ? lesson.room_code : undefined) ??
                (room && names.rooms?.[room]) ??
                lesson?.room_code ??
                lesson?.room_name ??
                extra?.room_name,
              extra: !!extra || !!entry?.extra_lesson_id,
              person:
                summary?.group_name ||
                lesson?.group_name ||
                extra?.group_name ||
                (group && names.teaching_groups?.[group]),
              changed: lesson?.change_type === "modified",
              recordStatus,
              action,
            };
          }),
        };
  return (
    <OverviewColumns
      main={
        display.day && (
          <DaySchedule
            title={scheduleTitle}
            day={scheduleDay}
            week={week}
            now={now}
            state={state}
            issue={issue}
            timetable={timetable}
            schedule={schedule}
            retry={retryContent}
            summary={
              scheduleDay === day && lessons.isSuccess && state.status === "ready" && total ? (
                <SignedProgress period="day" signed={completed} total={total} />
              ) : undefined
            }
            actions={
              timetableEnabled ? (
                <SectionLink prepareOnTouch={state.status === "ready"} href={timetableHref}>
                  {t("day.timetable")}
                </SectionLink>
              ) : (
                <SectionLink href={link("classbook", "view=lessons")}>
                  {t("tasks.journal")}
                </SectionLink>
              )
            }
          />
        )
      }
      side={
        <>
          {display.records &&
            journalActions &&
            (!display.day || !lessons.isSuccess || records.length > 0) && (
              <JournalPanel lessons={lessons} records={records} />
            )}
          {side}
        </>
      }
    />
  );
}
