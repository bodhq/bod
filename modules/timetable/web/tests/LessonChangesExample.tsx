import { TimetableGrid } from "../src/grid/components/TimetableGrid";
import { type CellLesson, TimetableCell } from "../src/grid/components/TimetableLesson";
import "../src/i18n";
import { AgendaChanges } from "../src/schedule/components/ScheduleLessonDetail";
import { lesson } from "./lesson";

const copy = { schedule: "Rozvrh", day: "Po", subject: "Matematika" };
const variants: Partial<CellLesson>[] = [
  {},
  { status: "Suplování", changes: { teacher: true, room: false, time: false } },
  { status: "Změna učebny", changes: { teacher: false, room: true, time: false } },
  { cancelled: true },
  { status: "Přesun", changes: { teacher: false, room: false, time: true } },
  { status: "Suplování · Změna učebny", changes: { teacher: true, room: true, time: false } },
];

export default function LessonChangesExample() {
  const daily = location.search === "?day";
  return (
    <div className="timetable-workspace">
      <TimetableGrid
        workspace
        view={daily ? "day" : "week"}
        label={copy.schedule}
        days={[{ id: "2026-09-07", label: copy.day }]}
        periods={variants.map((_, i) => ({
          id: String(i),
          position: i + 1,
          start: `${String(i + 8).padStart(2, "0")}:00`,
          end: `${String(i + 8).padStart(2, "0")}:45`,
        }))}
        renderCell={(_, period) => {
          const variant = variants[Number(period.id)];
          const change = variant?.changes;
          const row = {
            ...lesson,
            change_type: variant?.cancelled ? ("cancelled" as const) : ("modified" as const),
            teacher_name: "Eva Novotná",
            original_teacher_id: change?.teacher ? "previous" : lesson.teacher_id,
            original_teacher_name: change?.teacher && change.room ? null : "Jan Černý",
            room_code: "D202",
            original_room_id: change?.room ? "old" : lesson.room_id,
            starts_at: `2026-09-07T${period.start}:00+02:00`,
            ends_at: `2026-09-07T${period.end}:00+02:00`,
            original_starts_at: `2026-09-07T${change?.time ? "07:00" : period.start}:00+02:00`,
            original_ends_at: `2026-09-07T${change?.time ? "07:45" : period.end}:00+02:00`,
          };
          return (
            <TimetableCell
              lessons={[
                {
                  id: period.id,
                  title: copy.subject,
                  code: "MAT",
                  room: "D202",
                  teacher: "Eva Novotná",
                  ...variant,
                  agendaNotice:
                    daily && (change || variant?.cancelled) ? (
                      <AgendaChanges lesson={row} schedule={[]} />
                    ) : undefined,
                },
              ]}
            />
          );
        }}
      />
    </div>
  );
}
