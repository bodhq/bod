import type { Row } from "@bod/core";

import {
  Badge,
  Dialog,
  ErrorState,
  FormActions,
  Input,
  Select,
  useDiscardChanges,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { usePlacementMessages } from "../hooks/usePlacementMessages";
import { usePlacementRooms } from "../hooks/usePlacementRooms";
import { type PlanningContext, placementAdvice, placementIssues } from "../validation";
import { PlacementIssues } from "./PlacementIssues";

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
  const { adviceMessage } = usePlacementMessages();
  const { t, i18n } = useTranslation("timetable");
  const formId = useId();
  const [assignmentId, setAssignmentId] = useState(String(initial.teaching_assignment_id ?? ""));
  const [roomId, setRoomId] = useState(String(initial.room_id ?? ""));
  const [day, setDay] = useState(String(initial.day_of_week));
  const [slotId, setSlotId] = useState(String(initial.time_slot_id));
  const locked = Boolean(initial.is_locked);
  const values = {
    ...initial,
    teaching_assignment_id: assignmentId,
    day_of_week: Number(day),
    time_slot_id: slotId,
    room_id: roomId || null,
    is_locked: locked,
  };
  const roomOptions = usePlacementRooms(values, entries, assignments, context);
  const issues = assignmentId ? placementIssues(values, entries, assignments, context) : [];
  const advice = placementAdvice(values, entries, assignments, context, preferredTime).map(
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
  const save = useMutation({ mutationFn: () => onSave(values) });
  const dirty =
    assignmentId !== String(initial.teaching_assignment_id ?? "") ||
    roomId !== String(initial.room_id ?? "") ||
    day !== String(initial.day_of_week) ||
    slotId !== String(initial.time_slot_id) ||
    locked !== Boolean(initial.is_locked);
  const close = useDiscardChanges(dirty, save.isPending, onClose);
  const canSave = !!assignmentId && !!slot && !issues.length && !locked && !save.isPending;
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
          onValueChange={(value) => setAssignmentId(value)}
        >
          <option value="">{t("placement.chooseAssignment")}</option>
          {assignments.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {label(row)}
            </option>
          ))}
        </Select>
        {roomsAvailable ? (
          <Select
            searchable
            label={t("studio.room")}
            description={t("placement.roomOrderHint")}
            value={roomId}
            disabled={save.isPending}
            onValueChange={(value) => setRoomId(value)}
          >
            <option value="">{t("studio.noRoom")}</option>
            {roomOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            label={t("studio.room")}
            description={t("placement.roomUnavailable")}
            value={roomId}
            disabled={save.isPending}
            onChange={(event) => setRoomId(event.target.value)}
          />
        )}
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
