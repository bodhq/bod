import {
  addDays,
  Button,
  DetailSection,
  Dialog,
  downloadCsv,
  downloadText,
  ErrorState,
  schoolTimeZone,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { type BoardLesson, isCancelled, lessonRoom } from "../../schedule/board-lesson";
import { exportApi } from "../api";
import { scheduleCalendar } from "../schedule-export";
import { CalendarSubscriptions } from "./CalendarSubscriptions";

export function ScheduleExports({
  overview,
  lessons,
  incomplete,
  title,
  from,
  studentId = "",
}: {
  overview: boolean;
  lessons: BoardLesson[];
  incomplete: boolean;
  title: string;
  from: string;
  studentId?: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  const user = useAuthUser();
  const can = usePermissions();
  const role = schoolRole(user);
  const personal = !!role && can("timetable.read");
  const child = role === "parent" ? studentId : "";
  const selectionReady = !incomplete && lessons.length > 0;
  const selectedCalendar = overview || !personal || (!!studentId && !child);
  const calendar = useMutation({
    mutationFn: async () =>
      downloadText(
        "bod-timetable-personal.ics",
        await exportApi.calendar(from, addDays(from, 7), child),
        "text/calendar;charset=utf-8",
      ),
    retry: false,
  });
  const date = (value: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      timeZone: schoolTimeZone(),
      dateStyle: "medium",
    }).format(new Date(value));
  const time = (value: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      timeZone: schoolTimeZone(),
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  const sorted = [...lessons].sort(
    (a, b) => a.starts_at.localeCompare(b.starts_at) || a.group_name.localeCompare(b.group_name),
  );
  const headings = (["date", "time", "subject", "group", "teacher", "room", "status"] as const).map(
    (key) => t(`export.${key}`),
  );
  const rows = sorted.map((lesson) => [
    date(lesson.starts_at),
    `${time(lesson.starts_at)}–${time(lesson.ends_at)}`,
    lesson.subject_name,
    lesson.group_name,
    lesson.teacher_name,
    isCancelled(lesson) ? "" : (lessonRoom(lesson) ?? ""),
    t(
      isCancelled(lesson)
        ? "export.cancelled"
        : "id" in lesson
          ? "extra.title"
          : lesson.change_type !== null && lesson.change_type !== undefined
            ? "export.modified"
            : "export.scheduled",
    ),
  ]);
  const personalDownload = (
    <Button variant="secondary" isLoading={calendar.isPending} onClick={() => calendar.mutate()}>
      {t(selectedCalendar ? "export.personalCalendar" : "export.calendar")}
    </Button>
  );
  return (
    <>
      <Button
        variant="secondary"
        disabled={!personal && !selectionReady}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t("export.open")}
      </Button>
      {open && (
        <Dialog
          open
          title={t("export.title")}
          description={t(
            selectionReady ? "export.hint" : incomplete ? "export.incomplete" : "export.empty",
          )}
          onClose={() => setOpen(false)}
          showCancel
        >
          <div className="ui-stack">
            <p>{title}</p>
            {(selectionReady || !selectedCalendar) && (
              <div className="page-actions">
                {selectionReady && (
                  <Button
                    variant="secondary"
                    onClick={() => downloadCsv("bod-timetable.csv", headings, rows)}
                  >
                    {t("export.csv")}
                  </Button>
                )}
                {selectionReady && selectedCalendar && (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      downloadText(
                        "bod-timetable-selected.ics",
                        scheduleCalendar(
                          sorted,
                          (lesson) =>
                            `${t("export.group")}: ${lesson.group_name}\n${t("export.teacher")}: ${lesson.teacher_name}`,
                        ),
                        "text/calendar;charset=utf-8",
                      )
                    }
                  >
                    {t("export.selectedCalendar")}
                  </Button>
                )}
                {personal && !selectedCalendar && personalDownload}
              </div>
            )}
            {personal && (
              <DetailSection
                title={t(selectedCalendar ? "export.personal" : "export.subscription")}
              >
                {selectedCalendar && personalDownload}
                {calendar.isError && <ErrorState error={calendar.error} />}
                {user?.active_role && <CalendarSubscriptions studentId={child} />}
              </DetailSection>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
