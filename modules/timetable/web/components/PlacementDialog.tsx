import type { Row } from "@bod/core";

import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  ErrorState,
  Input,
  rowLabel,
  Select,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { weekdays } from "../editor";
import { type PlanningContext, placementAdvice, placementIssues } from "../planning";

export function PlacementDialog({
  initial,
  existing,
  assignments,
  entries,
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
  context: PlanningContext;
  roomsAvailable: boolean;
  label: (row: Row) => string;
  preferredTime: string;
  onClose: () => void;
  onSave: (values: Row) => Promise<void>;
}) {
  const formId = useId();
  const [assignmentId, setAssignmentId] = useState(String(initial.teaching_assignment_id ?? ""));
  const [roomId, setRoomId] = useState(String(initial.room_id ?? ""));
  const [locked, setLocked] = useState(Boolean(initial.is_locked));
  const values = {
    ...initial,
    teaching_assignment_id: assignmentId,
    room_id: roomId || null,
    is_locked: locked,
  };
  const issues = assignmentId ? placementIssues(values, entries, assignments, context) : [];
  const advice = placementAdvice(values, entries, assignments, context, preferredTime);
  const slot = context.slots.find((row) => row.id === initial.time_slot_id);
  const save = useMutation({ mutationFn: () => onSave(values) });
  return (
    <Dialog
      open
      title={existing ? "Upravit hodinu" : "Umístit hodinu"}
      description={`${weekdays[Number(initial.day_of_week) - 1]}, ${slot?.position}. hodina, ${String(slot?.start_time).slice(0, 5)}–${String(slot?.end_time).slice(0, 5)}`}
      onClose={() => {
        if (!save.isPending) onClose();
      }}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Select
          label="Výuka"
          required
          value={assignmentId}
          disabled={save.isPending}
          onValueChange={(value) => setAssignmentId(value)}
        >
          <option value="">Vyberte výuku…</option>
          {assignments.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {label(row)}
            </option>
          ))}
        </Select>
        {roomsAvailable ? (
          <Select
            label="Učebna"
            value={roomId}
            disabled={save.isPending}
            onValueChange={(value) => setRoomId(value)}
          >
            <option value="">Bez přiřazené učebny</option>
            {context.rooms.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {rowLabel(row)}, {String(row.capacity)} míst, {String(row.room_type_code)}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            label="Učebna"
            description="Jmenný seznam učeben není pro tuto roli dostupný. Pole můžete ponechat prázdné."
            value={roomId}
            disabled={save.isPending}
            onChange={(event) => setRoomId(event.target.value)}
          />
        )}
        {issues.length > 0 && (
          <div role="alert" className="rounded-lg bg-(--color-destructive)/5 p-4">
            <p className="font-semibold text-(--color-destructive)">Tady vzniká kolize</p>
            <ul className="mt-2 list-inside list-disc text-sm text-(--color-destructive)">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs">
              Upravte výuku či učebnu, nebo vyberte jiné místo na plátně.
            </p>
          </div>
        )}
        {advice.map((item) => (
          <p key={item} className="text-sm text-(--color-warning)">
            {item}
          </p>
        ))}
        <label className="flex items-center gap-3 text-sm">
          <Checkbox
            checked={locked}
            disabled={save.isPending}
            onChange={(event) => setLocked(event.target.checked)}
          />
          Zamknout umístění pro další plánování
        </label>
        {save.isError && <ErrorState error={save.error} />}
        <DialogActions>
          <div className="form-actions">
            <Button variant="secondary" disabled={save.isPending} onClick={onClose}>
              Zrušit
            </Button>
            <Button
              type="submit"
              form={formId}
              disabled={!assignmentId || !!issues.length}
              isLoading={save.isPending}
            >
              Uložit
            </Button>
          </div>
        </DialogActions>
      </form>
    </Dialog>
  );
}
