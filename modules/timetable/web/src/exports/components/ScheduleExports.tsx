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
  useTranslation,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { type BoardLesson, lessonRoom } from "../../schedule/board-lesson";
import { exportApi } from "../api";
import { scheduleCalendar } from "../schedule-export";
import { CalendarSubscriptions } from "./CalendarSubscriptions";

export function ScheduleExports({
  overview,
  lessons,
  pending,
  title,
  from,
  studentId = "",
}: {
  overview: boolean;
  lessons: BoardLesson[];
  pending: boolean;
  title: string;
  from: string;
  studentId?: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  const personal = schoolRole(useAuthUser()) !== null;
  const calendar = useMutation({
    mutationFn: async () =>
      downloadText(
        "bod-timetable-personal.ics",
        await exportApi.calendar(from, addDays(from, 7), studentId),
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
    lessonRoom(lesson) ?? "",
    t(
      "id" in lesson
        ? "extra.title"
        : lesson.change_type === "cancelled"
          ? "export.cancelled"
          : lesson.change_type !== null && lesson.change_type !== undefined
            ? "export.modified"
            : "export.scheduled",
    ),
  ]);
  return (
    <>
      <Button
        variant="secondary"
        disabled={pending || !lessons.length}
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
          description={t("export.hint")}
          onClose={() => setOpen(false)}
          showCancel
        >
          <div className="ui-stack">
            <p>{title}</p>
            <div className="page-actions">
              <Button
                variant="secondary"
                onClick={() => downloadCsv("bod-timetable.csv", headings, rows)}
              >
                {t("export.csv")}
              </Button>
              <Button
                variant="secondary"
                isLoading={!overview && calendar.isPending}
                onClick={() =>
                  personal && !overview
                    ? calendar.mutate()
                    : downloadText(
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
                {t(overview ? "export.selectedCalendar" : "export.calendar")}
              </Button>
            </div>
            {!overview && calendar.isError && <ErrorState error={calendar.error} />}
            {personal && (
              <DetailSection title={t(overview ? "export.personal" : "export.subscription")}>
                {overview && (
                  <>
                    <Button
                      variant="secondary"
                      isLoading={calendar.isPending}
                      onClick={() => calendar.mutate()}
                    >
                      {t("export.personalCalendar")}
                    </Button>
                    {calendar.isError && <ErrorState error={calendar.error} />}
                  </>
                )}
                <CalendarSubscriptions studentId={studentId} key={studentId} />
              </DetailSection>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
