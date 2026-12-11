import type { Row } from "@bod/core";
import type { ReactNode } from "react";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { useTranslation } from "@bod/core";

import { classGroupLabel } from "../../../grid/names";
import { TimetableGrid } from "../../../grid/TimetableGrid";
import { TimetableLesson } from "../../../grid/TimetableLesson";
import { usePlacementMessages } from "../hooks/usePlacementMessages";
import { placementAdvice, placementIssues } from "../validation";

type Model = Omit<
  Pick<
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
    | "groupId"
    | "name"
    | "writable"
    | "moving"
    | "place"
  >,
  "assignments"
> & { assignments: Row[] };
export function TimetableCanvas({
  model,
  toolbar,
  footer,
  actions,
  description,
  validateLocally = true,
}: {
  model: Model;
  toolbar?: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
  description?: string;
  validateLocally?: boolean;
}) {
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
  const { issueMessage, adviceMessage } = usePlacementMessages();
  const { t, i18n } = useTranslation("timetable");
  const classGroup = context.groups.find(
    (group) => group.id === model.groupId && group.source_class_id,
  );
  const renderEntry = (entry: Row) => {
    const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
    const warnings = validateLocally
      ? placementIssues(entry, entries, assignments, context).map(issueMessage)
      : [];
    const fullGroup = assignment ? group(assignment) : t("studio.group");
    return (
      <TimetableLesson
        key={String(entry.id)}
        title={assignment ? subject(assignment) : t("studio.teaching")}
        code={assignment?.subject_code == null ? undefined : String(assignment.subject_code)}
        group={fullGroup}
        groupLabel={classGroupLabel(fullGroup, classGroup ? String(classGroup.name) : undefined)}
        compact
        layout="editor"
        selectLabel={
          selected && writable
            ? t(moving ? "studio.moveAt" : "studio.placeAt", {
                day: days[Number(entry.day_of_week) - 1] ?? "",
                position: slots.find((slot) => slot.id === entry.time_slot_id)?.position ?? "",
              })
            : undefined
        }
        room={entry.room_id ? name(entry.room_id, "rooms", t("studio.room")) : t("studio.noRoom")}
        teacher={assignment ? name(assignment.teacher_id, "users", t("studio.teacher")) : undefined}
        selected={inspectedId === entry.id || moving?.id === entry.id}
        locked={!!entry.is_locked}
        warning={warnings[0]}
        onSelect={() => {
          if (selected && writable) {
            place(Number(entry.day_of_week), String(entry.time_slot_id));
            return;
          }
          setInspectedId(String(entry.id));
        }}
      />
    );
  };
  return (
    <TimetableGrid
      toolbar={toolbar}
      footer={footer}
      compact
      label={t("studio.canvas")}
      actions={actions}
      description={description}
      days={days.map((day, index) => ({
        id: String(index + 1),
        label: day,
        shortLabel: new Intl.DateTimeFormat(i18n.resolvedLanguage, {
          weekday: "short",
          timeZone: "UTC",
        }).format(new Date(Date.UTC(2024, 0, index + 1))),
      }))}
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
        const issues = selected
          ? placementIssues(preview, entries, assignments, context).map(issueMessage)
          : [];
        const advice = selected
          ? placementAdvice(preview, entries, assignments, context, preferredTime).map(
              adviceMessage,
            )
          : [];
        if (!cell.length && !writable) return null;
        return (
          <div
            className={`planner-slot ${selected ? (issues.length ? "planner-slot-conflict" : advice.length || !context.membershipAvailable ? "planner-slot-advice" : "planner-slot-clear") : ""}`}
          >
            <div className="planner-slot-lessons">
              {cell
                .sort((a, b) => {
                  const first = assignments.find((row) => row.id === a.teaching_assignment_id);
                  const second = assignments.find((row) => row.id === b.teaching_assignment_id);
                  return (first ? group(first) : "").localeCompare(second ? group(second) : "");
                })
                .map(renderEntry)}
            </div>
            {writable && !cell.length && (
              <button
                tabIndex={0}
                type="button"
                aria-label={t(moving ? "studio.moveAt" : "studio.placeAt", {
                  day: day.label,
                  position: slot.position,
                })}
                title={
                  [
                    ...issues,
                    ...advice,
                    ...(!context.membershipAvailable ? [t("placement.unverified")] : []),
                  ].join(". ") || t("studio.openPlacement")
                }
                className="planner-place ui-link"
                disabled={!assignments.length}
                onClick={() => place(index + 1, String(slot.id))}
              >
                <span>
                  {selected
                    ? issues.length
                      ? t("studio.inspectPlace")
                      : moving
                        ? t("studio.moveHere")
                        : t("studio.placeHere")
                    : "+"}
                </span>
              </button>
            )}
          </div>
        );
      }}
    />
  );
}
