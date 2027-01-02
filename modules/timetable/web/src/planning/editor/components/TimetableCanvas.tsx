import type { Row, RowAction } from "@bod/core";
import type { ReactNode } from "react";
import type { useLessonDrag } from "../hooks/useLessonDrag";
import type { useLessonSwap } from "../hooks/useLessonSwap";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { Tooltip, useTranslation } from "@bod/core";
import { AlertTriangle, ArrowRight, Info, Plus } from "lucide-react";

import { TimetableGrid } from "../../../grid/components/TimetableGrid";
import { type CellLesson, TimetableCell } from "../../../grid/components/TimetableLesson";
import { classGroupLabel } from "../../../grid/names";
import { canvasGrid } from "../canvas-grid";
import { usePlacementMessages } from "../hooks/usePlacementMessages";
import { placementBlock, placementEdit } from "../placements";
import { placementAdvice, placementBatch, placementIssues } from "../validation";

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

// pro interaktivni rozvrh, posun omez na platno a zachovej pristup k nastrojum.
export function TimetableCanvas({
  model,
  editing,
  drag,
  swap,
  toolbar,
  footer,
  actions,
  description,
  validateLocally = true,
  renderDetail,
}: {
  model: Model;
  drag?: ReturnType<typeof useLessonDrag>;
  editing?: ReturnType<typeof useTimetableStudio>;
  swap?: ReturnType<typeof useLessonSwap>;
  toolbar?: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
  description?: string;
  validateLocally?: boolean;
  renderDetail?: (entry: Row, assignment?: Row) => ReactNode;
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
  const dragging = drag?.entry ?? drag?.assignment;
  const swapping = swap?.active;
  const canPlace = writable && (!editing || !!editing.visibleAssignments.length);
  const targetMode = !!(dragging || (selected && writable));
  const members = editing?.planning.rows("teaching_block_members") ?? [];
  const byId = new Map(assignments.map((item) => [item.id, item]));
  const checked = new Map(editing?.checked.map((item) => [item.row.id, item.issues]));
  const cells = new Map<string, Row[]>();
  for (const entry of visibleEntries) {
    const key = [entry.day_of_week, entry.time_slot_id].join(":");
    const cell = cells.get(key) ?? [];
    cell.push(entry);
    cells.set(key, cell);
  }
  const lessonProps = (entry: Row, onPlace: () => void, destinationHint?: string): CellLesson => {
    const assignment = byId.get(entry.teaching_assignment_id);
    const warnings = validateLocally
      ? (
          checked.get(String(entry.id)) ?? placementIssues(entry, entries, assignments, context)
        ).map(issueMessage)
      : [];
    // v celoskolnim pohledu pocitame vymenu az po vyberu konkretni dvojice
    const proposed =
      swap?.source && swap.source.id !== entry.id && (model.groupId || editing?.teacherId)
        ? swap.target(swap.source, entry)
        : undefined;
    const targetWarning = proposed?.problem ?? proposed?.warning;
    const fullGroup = assignment ? group(assignment) : t("studio.group");
    const inspect = () => setInspectedId(String(entry.id));
    const contextActions =
      editing && assignment
        ? {
            disabled: !!(swapping || selected || dragging),
            items: (): RowAction[] => {
              const actions: RowAction[] = [{ label: t("review.openLesson"), onClick: inspect }];
              if (!editing.writable || entry.is_locked) return actions;
              // navazane hodiny hledame jen pri otevreni nabidky
              const { locked } = placementBlock(entries, assignments, members, entry, slots);
              actions.push({
                label: t("studio.move"),
                disabled: locked,
                onClick: () => editing.setMoving(entry),
              });
              if (swap && editing.data.overview?.revision) {
                actions.push({
                  label: t("swap.action"),
                  disabled: locked,
                  onClick: () => swap.start(entry),
                });
              }
              actions.push({
                label: t("studio.editLesson"),
                onClick: () => editing.setEditor({ initial: entry, existing: entry }),
              });
              return actions;
            },
          }
        : undefined;
    return {
      id: String(entry.id),
      contextActions,
      subjectId: assignment?.subject_id ? String(assignment.subject_id) : undefined,
      dragging: drag?.entry?.id === entry.id,
      dimmed: !!targetWarning && context.membershipAvailable,
      description:
        targetWarning ??
        (swapping
          ? entry.is_locked
            ? t("studio.unlockBeforeEditing")
            : t(swap.source ? "swap.second" : "swap.first")
          : (destinationHint ??
            (editing?.writable && !entry.is_locked ? t("board.drop") : undefined))),
      drag:
        drag && editing?.writable && !swapping && !selected && !entry.is_locked
          ? (event) => drag.start(event, entry)
          : undefined,
      title: assignment ? subject(assignment) : t("studio.teaching"),
      code: assignment?.subject_code == null ? undefined : String(assignment.subject_code),
      group: fullGroup,
      groupLabel: classGroupLabel(fullGroup, classGroup ? String(classGroup.name) : undefined),
      selectLabel: swapping
        ? t(
            swap.source?.id === entry.id
              ? "swap.reset"
              : swap.source
                ? "swap.second"
                : "swap.first",
          )
        : selected && writable
          ? t(moving ? "studio.moveAt" : "studio.placeAt", {
              day: days[Number(entry.day_of_week) - 1] ?? "",
              position: slots.find((slot) => slot.id === entry.time_slot_id)?.position ?? "",
            })
          : undefined,
      room: entry.room_id ? name(entry.room_id, "rooms", t("studio.room")) : t("studio.noRoom"),
      teacher:
        assignment && assignment.teacher_id !== editing?.teacherId
          ? name(assignment.teacher_id, "users", t("studio.teacher"))
          : undefined,
      selected:
        inspectedId === entry.id || moving?.id === entry.id || swap?.source?.id === entry.id,
      locked: !!entry.is_locked,
      warning: warnings[0],
      detail: renderDetail?.(entry, assignment),
      onSelect: renderDetail
        ? undefined
        : () => {
            if (swapping) return swap.choose(entry, proposed);
            if (selected && writable) {
              onPlace();
              return;
            }
            inspect();
          },
    };
  };
  const inspected = inspectedId && visibleEntries.find((entry) => entry.id === inspectedId);
  return (
    <TimetableGrid
      defaultDay={inspected ? String(inspected.day_of_week) : undefined}
      perspective={[model.groupId, editing?.teacherId, editing?.week?.id].join(":")}
      toolbar={toolbar}
      footer={footer}
      compact
      label={t("studio.canvas")}
      actions={
        actions ? (
          <div className="planner-canvas-actions">
            <div inert={!!dragging}>{actions}</div>
            {drag && dragging && (
              <span ref={drag.notice} className="planner-drag-feedback" role="status">
                {t(drag.assignment ? "board.addDrop" : "board.drop")}
              </span>
            )}
          </div>
        ) : undefined
      }
      description={description}
      {...canvasGrid(days, slots, i18n.resolvedLanguage)}
      blockKey={(day, period) => {
        const cell = cells.get([day.id, period.id].join(":"));
        const entry = cell?.length === 1 ? cell[0] : undefined;
        return entry?.teaching_assignment_id
          ? JSON.stringify([entry.teaching_assignment_id, entry.room_id])
          : undefined;
      }}
      renderCell={(day, period) => {
        const index = Number(day.id) - 1;
        const slot = { id: period.id, position: period.position };
        const cell = cells.get([day.id, period.id].join(":")) ?? [];
        const preview = drag?.entry
          ? { ...drag.entry, day_of_week: index + 1, time_slot_id: slot.id }
          : drag?.assignment
            ? {
                ...candidate(index + 1, slot.id),
                teaching_assignment_id: drag.assignment.id,
                room_id: null,
              }
            : candidate(index + 1, slot.id);
        const source = drag?.entry ?? moving;
        const origin =
          source && source.day_of_week === index + 1 && source.time_slot_id === slot.id;
        const dragSwap = !!(drag?.entry && swap && cell.length);
        const destination = targetMode && !origin && !dragSwap;
        const edit = destination
          ? placementEdit(entries, assignments, members, slots, preview, source ?? undefined)
          : undefined;
        const batch = edit ? placementBatch(edit.rows, entries, assignments, context) : null;
        const issues = edit?.error ? [t(edit.error)] : (batch?.issues.map(issueMessage) ?? []);
        const advice = batch
          ? placementAdvice(preview, batch.otherEntries, assignments, context, preferredTime).map(
              adviceMessage,
            )
          : [];
        const caution = advice.length > 0 || !context.membershipAvailable;
        const hint =
          issues[0] ??
          advice[0] ??
          t(!context.membershipAvailable ? "placement.unverified" : "board.target");
        const onPlace = () => {
          if (source && editing && edit?.rows.length && !issues.length && !caution) {
            editing.reviewPlacement(preview, edit.rows, source);
          } else if (dragging && editing) {
            editing.setEditor({ initial: preview, existing: drag?.entry });
          } else {
            place(index + 1, slot.id);
          }
        };
        if (!cell.length && !canPlace) return null;
        return (
          <Tooltip label={hint} disabled={!destination || (!cell.length && !swapping)}>
            <div
              ref={
                dragging && !origin
                  ? drag?.target((element) => {
                      if (!drag.entry || !swap || !cell.length)
                        return {
                          problem: issues[0],
                          warning: caution ? hint : undefined,
                          hint,
                          onPlace,
                        };
                      const lesson = element.closest<HTMLElement>("[data-lesson-id]");
                      const target =
                        cell.length === 1
                          ? cell[0]
                          : cell.find((entry) => entry.id === lesson?.dataset.lessonId);
                      if (!target) return { problem: t("swap.group") };
                      const action = swap.target(drag.entry, target);
                      return lesson ? { ...action, highlight: lesson } : action;
                    })
                  : undefined
              }
              data-vacant={!cell.length || undefined}
              className={`planner-slot ${destination ? (issues.length ? "planner-slot-conflict" : caution ? "planner-slot-advice" : "planner-slot-clear") : ""}`}
            >
              {destination && !!cell.length && (
                <span className="planner-destination">
                  {issues.length ? (
                    <AlertTriangle size={14} />
                  ) : caution ? (
                    <Info size={14} />
                  ) : (
                    <ArrowRight size={14} />
                  )}
                  <span className="sr-only">{hint}</span>
                </span>
              )}
              <TimetableCell
                lessons={cell
                  .sort((a, b) => {
                    const first = byId.get(a.teaching_assignment_id);
                    const second = byId.get(b.teaching_assignment_id);
                    return (first ? group(first) : "").localeCompare(
                      second ? group(second) : "",
                      i18n.resolvedLanguage,
                      { numeric: true },
                    );
                  })
                  .map((entry) => lessonProps(entry, onPlace, destination ? hint : undefined))}
              />
              {canPlace && !swapping && !cell.length && (
                <Tooltip
                  label={
                    [
                      ...issues,
                      ...advice,
                      ...(!context.membershipAvailable ? [t("placement.unverified")] : []),
                    ].join(". ") || t("studio.openPlacement")
                  }
                >
                  <button
                    tabIndex={0}
                    type="button"
                    aria-label={t(moving ? "studio.moveAt" : "studio.placeAt", {
                      day: day.label,
                      position: slot.position,
                    })}
                    aria-description={destination ? hint : undefined}
                    className="planner-place"
                    disabled={!assignments.length}
                    onClick={onPlace}
                  >
                    {destination && issues.length ? (
                      <AlertTriangle size={18} aria-hidden="true" />
                    ) : destination && caution ? (
                      <Info size={18} aria-hidden="true" />
                    ) : moving ? (
                      <ArrowRight size={18} aria-hidden="true" />
                    ) : (
                      <Plus size={18} aria-hidden="true" />
                    )}
                  </button>
                </Tooltip>
              )}
            </div>
          </Tooltip>
        );
      }}
    />
  );
}
