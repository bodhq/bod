import type { Row } from "@bod/core";
import type { ReactNode } from "react";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { Button, Dialog } from "@bod/core";
import { useState } from "react";

import { placementAdvice, placementIssues } from "../planning";
import { TimetableGrid } from "./TimetableGrid";
import { TimetableLesson } from "./TimetableLesson";

type Model = Pick<
  ReturnType<typeof useTimetableStudio>,
  | "days"
  | "visibleEntries"
  | "slots"
  | "candidate"
  | "selected"
  | "entries"
  | "assignments"
  | "context"
  | "preferredTime"
  | "inspectedId"
  | "setInspectedId"
  | "subject"
  | "group"
  | "name"
  | "writable"
  | "moving"
  | "place"
>;
export function TimetableCanvas({ model, toolbar }: { model: Model; toolbar?: ReactNode }) {
  const {
    days,
    visibleEntries,
    slots,
    candidate,
    selected,
    entries,
    assignments,
    context,
    preferredTime,
    inspectedId,
    setInspectedId,
    subject,
    group,
    name,
    writable,
    moving,
    place,
  } = model;
  const [multiple, setMultiple] = useState<Row[] | null>(null);
  const renderEntry = (entry: Row) => {
    const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
    const warnings = placementIssues(entry, entries, assignments, context);
    return (
      <TimetableLesson
        key={String(entry.id)}
        title={assignment ? subject(assignment) : "Výuka"}
        code={assignment?.subject_code == null ? undefined : String(assignment.subject_code)}
        group={assignment ? group(assignment) : "Skupina"}
        room={entry.room_id ? name(entry.room_id, "rooms", "Učebna") : "Bez učebny"}
        teacher={assignment ? name(assignment.teacher_id, "users", "Vyučující") : undefined}
        selected={inspectedId === entry.id}
        locked={!!entry.is_locked}
        warning={warnings[0]}
        onSelect={() => {
          setInspectedId(String(entry.id));
          setMultiple(null);
        }}
      />
    );
  };
  return (
    <>
      <TimetableGrid
        toolbar={toolbar}
        label="Příprava týdenního rozvrhu"
        days={days.map((day, index) => ({ id: String(index + 1), label: day }))}
        periods={slots.map((slot) => ({
          id: String(slot.id),
          position: Number(slot.position),
          start: String(slot.start_time).slice(0, 5),
          end: String(slot.end_time).slice(0, 5),
        }))}
        renderCell={(day, period) => {
          const index = Number(day.id) - 1;
          const slot = { id: period.id, position: period.position };
          const cell = visibleEntries.filter(
            (row) => Number(row.day_of_week) === index + 1 && row.time_slot_id === slot.id,
          );
          const preview = candidate(index + 1, String(slot.id));
          const issues = selected ? placementIssues(preview, entries, assignments, context) : [];
          const advice = selected
            ? placementAdvice(preview, entries, assignments, context, preferredTime)
            : [];
          if (!cell.length && !writable) return null;
          return (
            <div
              className={`planner-slot ${selected ? (issues.length ? "planner-slot-conflict" : advice.length ? "planner-slot-advice" : "planner-slot-clear") : ""}`}
            >
              {cell.length > 1 ? (
                <Button
                  variant="secondary"
                  className="timetable-multiple"
                  onClick={() => setMultiple(cell)}
                >
                  {cell.length} souběžných hodin
                </Button>
              ) : (
                cell.map(renderEntry)
              )}
              {writable && (
                <button
                  tabIndex={0}
                  type="button"
                  aria-label={`${moving ? "Přesunout do" : "Přidat hodinu"}: ${day.label}, ${slot.position}. hodina`}
                  title={[...issues, ...advice].join(". ") || "Otevřít umístění hodiny"}
                  className="planner-place ui-link"
                  disabled={!assignments.length}
                  onClick={() => place(index + 1, String(slot.id))}
                >
                  <span>
                    {selected
                      ? issues.length
                        ? "! Prověřit místo"
                        : moving
                          ? "Sem přesunout"
                          : "+ Umístit"
                      : "+"}
                  </span>
                  {selected && (issues.length > 0 || advice.length > 0) && (
                    <span className="text-[11px] font-normal">{issues[0] ?? advice[0]}</span>
                  )}
                </button>
              )}
            </div>
          );
        }}
      />
      <Dialog
        open={!!multiple}
        onClose={() => setMultiple(null)}
        title="Souběžné hodiny"
        showCancel
      >
        <div className="timetable-multiple-list">{multiple?.map(renderEntry)}</div>
      </Dialog>
    </>
  );
}
