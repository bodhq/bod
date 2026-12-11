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
import { type PlanningContext, placementAdvice, placementIssues } from "../validation";
import { PlacementIssues } from "./PlacementIssues";
import { PlacementRoomSelect } from "./PlacementRoomSelect";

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
  const { t, i18n } = useTranslation("timetable");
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
  const linkedIds = new Set(rows.map((row) => row.id));
  const otherEntries = entries.filter((row) => !linkedIds.has(row.id));
  const neighbors = (row: Row) => otherEntries.concat(rows.filter((other) => other.id !== row.id));
  const issues = assignmentId
    ? rows.flatMap((row) => placementIssues(row, neighbors(row), assignments, context))
    : [];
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
  const slot = context.slots.find((row) => row.id === slotId);
  const days = Array.from({ length: 7 }, (_, index) => ({
    value: String(index + 1),
    label: new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      weekday: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2024, 0, index + 1))),
  }));
  const save = useMutation({ mutationFn: () => onSave(values, rows) });
  const dirty =
    assignmentId !== String(initial.teaching_assignment_id ?? "") ||
    roomId !== String(initial.room_id ?? "") ||
    day !== String(initial.day_of_week) ||
    slotId !== String(initial.time_slot_id) ||
    locked !== Boolean(initial.is_locked) ||
    Object.values(linkedRooms).some(Boolean);
  const close = useDiscardChanges(dirty, save.isPending, onClose);
  const canSave =
    !!assignmentId &&
    !!slot &&
    !issues.length &&
    !edit.error &&
    !locked &&
    !save.isPending &&
    (!existing || dirty);
  return (
    <Dialog
      open
      busy={save.isPending}
      title={t(existing ? "studio.editLesson" : "placement.title")}
      description={t("placement.description")}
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
        <div className="ui-form-grid" data-layout="filters">
          <Select
            label={t("placement.day")}
            value={day}
            onValueChange={setDay}
            disabled={save.isPending || locked}
          >
            {days.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <Select
            label={t("placement.period")}
            value={slotId}
            onValueChange={setSlotId}
            disabled={save.isPending || locked}
          >
            {context.slots.map((item) => (
              <option key={String(item.id)} value={String(item.id)}>
                {t("placement.slot", {
                  position: Number(item.position),
                  from: String(item.start_time).slice(0, 5),
                  to: String(item.end_time).slice(0, 5),
                })}
              </option>
            ))}
          </Select>
        </div>
        <Select
          searchable
          label={t("placement.assignment")}
          description={existing ? t("placement.assignmentFixed") : undefined}
          required
          value={assignmentId}
          disabled={save.isPending || !!existing}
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
        <p>{t("commands.lockAfter")}</p>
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
