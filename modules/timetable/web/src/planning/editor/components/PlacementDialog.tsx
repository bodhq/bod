import type { Row } from "@bod/core";

import {
  Badge,
  Dialog,
  ErrorState,
  FormActions,
  Select,
  useDiscardChanges,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { usePlacementMessages } from "../hooks/usePlacementMessages";
import { placementEdit } from "../placements";
import { type PlanningContext, placementAdvice, placementBatch } from "../validation";
import { PlacementIssues } from "./PlacementIssues";
import { PlacementRoomSelect } from "./PlacementRoomSelect";
import { PlacementTime } from "./PlacementTime";

export function PlacementDialog({
  initial,
  existing,
  assignments,
  entries,
  blockMembers,
  context,
  roomsAvailable,
  label,
  preferredTime,
  onClose,
  onSave,
}: {
  initial: Row;
  existing?: Row;
  assignments: Row[];
  entries: Row[];
  blockMembers: Row[];
  context: PlanningContext;
  roomsAvailable: boolean;
  label: (row: Row) => string;
  preferredTime: string;
  onClose: () => void;
  onSave: (values: Row, rows: Row[]) => Promise<void>;
}) {
  const { adviceMessage } = usePlacementMessages();
  const { t } = useTranslation("timetable");
  const formId = useId();
  const [assignmentId, setAssignmentId] = useState(String(initial.teaching_assignment_id ?? ""));
  const [roomId, setRoomId] = useState(String(initial.room_id ?? ""));
  const [day, setDay] = useState(String(initial.day_of_week));
  const [slotId, setSlotId] = useState(String(initial.time_slot_id));
  const [linkedRooms, setLinkedRooms] = useState<Record<string, string>>({});
  const locked = Boolean(initial.is_locked);
  const values = {
    ...initial,
    teaching_assignment_id: assignmentId,
    day_of_week: Number(day),
    time_slot_id: slotId,
    room_id: roomId || null,
    is_locked: locked,
  };
  const edit = placementEdit(entries, assignments, blockMembers, context.slots, values, existing);
  const rows = edit.rows.map(
    (row): Row =>
      !existing &&
      row.teaching_assignment_id !== assignmentId &&
      String(row.teaching_assignment_id) in linkedRooms
        ? { ...row, room_id: linkedRooms[String(row.teaching_assignment_id)] || null }
        : row,
  );
  const batch = placementBatch(rows, entries, assignments, context);
  const { neighbors, otherEntries } = batch;
  const issues = assignmentId ? batch.issues : [];
  const peers = !existing
    ? [
        ...new Map(
          rows
            .filter((row) => row.teaching_assignment_id !== assignmentId)
            .map((row) => [row.teaching_assignment_id, row]),
        ).values(),
      ]
    : [];
  const advice = placementAdvice(values, otherEntries, assignments, context, preferredTime).map(
    adviceMessage,
  );
  const assignment = existing && assignments.find((row) => row.id === assignmentId);
  const slot = context.slots.find((row) => row.id === slotId);
  const save = useMutation({ mutationFn: () => onSave(values, rows) });
  const dirty =
    assignmentId !== String(initial.teaching_assignment_id ?? "") ||
    roomId !== String(initial.room_id ?? "") ||
    day !== String(initial.day_of_week) ||
    slotId !== String(initial.time_slot_id) ||
    locked !== Boolean(initial.is_locked) ||
    Object.values(linkedRooms).some(Boolean);
  const close = useDiscardChanges(dirty, save.isPending, onClose);
  const changed = existing
    ? day !== String(existing.day_of_week) ||
      slotId !== String(existing.time_slot_id) ||
      roomId !== String(existing.room_id ?? "")
    : true;
  const canSave =
    !!assignmentId &&
    !!slot &&
    !issues.length &&
    !edit.error &&
    !locked &&
    !save.isPending &&
    changed;
  return (
    <Dialog
      open
      busy={save.isPending}
      title={t(existing ? "studio.editLesson" : "placement.title")}
      description={assignment ? label(assignment) : t("placement.description")}
      onClose={close}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) save.mutate();
        }}
      >
        {edit.rows.length > 1 && (
          <p role="status">
            {t(existing ? "placement.linkedMove" : "placement.linkedPlacement", {
              count: edit.rows.length,
            })}
          </p>
        )}
        {edit.error && <p role="alert">{t(edit.error)}</p>}
        <PlacementTime
          day={day}
          slotId={slotId}
          slots={context.slots}
          disabled={save.isPending || locked}
          onDay={setDay}
          onSlot={setSlotId}
        />
        {!existing && (
          <Select
            searchable
            label={t("placement.assignment")}
            required
            value={assignmentId}
            disabled={save.isPending}
            onValueChange={(value) => {
              setAssignmentId(value);
              setLinkedRooms({});
            }}
          >
            <option value="">{t("placement.chooseAssignment")}</option>
            {assignments.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {label(row)}
              </option>
            ))}
          </Select>
        )}
        <PlacementRoomSelect
          entry={values}
          entries={neighbors(values)}
          assignments={assignments}
          context={context}
          available={roomsAvailable}
          disabled={save.isPending}
          onChange={setRoomId}
        />
        {peers.map((peer) => (
          <PlacementRoomSelect
            key={String(peer.teaching_assignment_id)}
            entry={peer}
            entries={neighbors(peer)}
            assignments={assignments}
            context={context}
            available={roomsAvailable}
            disabled={save.isPending || !!peer.is_locked}
            label={t("placement.linkedRoom", {
              assignment: label(
                assignments.find((row) => row.id === peer.teaching_assignment_id) ?? {},
              ),
            })}
            onChange={(value) =>
              setLinkedRooms((previous) => ({
                ...previous,
                [String(peer.teaching_assignment_id)]: value,
              }))
            }
          />
        ))}
        {!context.membershipAvailable && (
          <div className="ui-stack" role="status">
            <Badge kind="status" tone="warning">
              {t("placement.unverified")}
            </Badge>
            <p className="text-sm text-(--color-muted-foreground)">
              {t("placement.unverifiedHint")}
            </p>
          </div>
        )}
        {issues.length > 0 && (
          <div role="alert" className="ui-stack">
            <Badge kind="status" tone="danger">
              {t("placement.conflicts")}
            </Badge>
            <PlacementIssues issues={issues} />
            <p className="mt-2 text-xs">{t("placement.conflictHint")}</p>
          </div>
        )}
        {advice.map((item) => (
          <p key={item} className="text-sm text-(--color-warning)">
            {item}
          </p>
        ))}
        {save.isError && <ErrorState error={save.error} />}
        <FormActions
          onCancel={close}
          dirty={dirty}
          pending={save.isPending}
          form={formId}
          disabled={!canSave}
          submitLabel={t("commands.preview")}
        />
      </form>
    </Dialog>
  );
}
