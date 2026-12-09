import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  BadgeGroup,
  Button,
  ChoiceGroup,
  Dialog,
  ErrorState,
  NavigationButton,
  patchRow,
  rowLabel,
  Select,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";

import { placementIssues } from "../validation";
import { PlacementIssues } from "./PlacementIssues";

type Model = ReturnType<typeof useTimetableStudio>;

export function PlacementInspector({ model }: { model: Model }) {
  const { t, i18n } = useTranslation("timetable");
  const { inspected, inspectedAssignment, subject, group, name, slots, writable } = model;
  const toggleLock = useMutation({
    mutationFn: async () => {
      if (!inspected) return;
      await patchRow(model.resource, inspected, { is_locked: !inspected.is_locked });
      await model.refresh();
    },
  });
  if (!inspected || !inspectedAssignment) return null;
  const close = () => model.setInspectedId("");
  const day = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2024, 0, Number(inspected.day_of_week))));
  return (
    <Dialog
      open
      title={subject(inspectedAssignment)}
      onClose={close}
      showCancel
      busy={toggleLock.isPending}
    >
      <div className="ui-stack">
        <BadgeGroup>
          <Badge kind="group">{group(inspectedAssignment)}</Badge>
          <Badge kind="person">
            {name(inspectedAssignment.teacher_id, "users", t("studio.teacher"))}
          </Badge>
          <Badge kind="time">
            {t("studio.lessonTime", {
              day,
              position: slots.find((row) => row.id === inspected.time_slot_id)?.position ?? "?",
            })}
          </Badge>
          <Badge kind="room">
            {inspected.room_id
              ? name(inspected.room_id, "rooms", t("studio.room"))
              : t("studio.noRoom")}
          </Badge>
          {inspected.is_locked && <Badge kind="locked">{t("studio.locked")}</Badge>}
        </BadgeGroup>
        <PlacementIssues
          issues={placementIssues(inspected, model.entries, model.assignments, model.context)}
        />
        {toggleLock.isError && <ErrorState error={toggleLock.error} />}
        {writable && (
          <div className="form-actions">
            <Button
              disabled={!!inspected.is_locked || toggleLock.isPending}
              onClick={() => {
                close();
                model.setEditor({ initial: inspected, existing: inspected });
              }}
            >
              {t("studio.editLesson")}
            </Button>
            <Button
              variant="secondary"
              disabled={!!inspected.is_locked}
              onClick={() => {
                model.setMoving(inspected);
                close();
              }}
            >
              {t("studio.move")}
            </Button>
            <Button
              variant="secondary"
              isLoading={toggleLock.isPending}
              onClick={() => toggleLock.mutate()}
            >
              {t(inspected.is_locked ? "commands.unlock" : "commands.lock")}
            </Button>
            <Button
              tone="danger"
              variant="secondary"
              disabled={!!inspected.is_locked || toggleLock.isPending}
              onClick={() =>
                model.confirm({
                  title: t("studio.removeTitle"),
                  description: t("studio.removeHint"),
                  confirmLabel: t("studio.remove"),
                  destructive: true,
                  onConfirm: async () => {
                    model.reviewRows([], [String(inspected.id)]);
                    close();
                  },
                })
              }
            >
              {t("studio.remove")}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function PlacementTools({ model }: { model: Model }) {
  const { t } = useTranslation("timetable");
  const { selected, week, moving, roomId, writable } = model;
  if (!week || !writable) return null;
  return (
    <fieldset
      className="planner-placement-tools"
      aria-label={t("studio.options")}
      disabled={!selected}
    >
      <Select
        searchable
        label={t("studio.roomChoice")}
        value={roomId}
        disabled={!selected || !!moving}
        onValueChange={model.setRoomId}
      >
        <option value="">{t("studio.chooseRoomLater")}</option>
        {model.planning
          .rows("rooms")
          .filter(
            (room) =>
              room.is_active !== false &&
              (!selected?.required_room_type_code ||
                room.room_type_code === selected.required_room_type_code),
          )
          .map((room) => (
            <option key={String(room.id)} value={String(room.id)}>
              {t("studio.roomOption", { name: rowLabel(room), capacity: String(room.capacity) })}
            </option>
          ))}
      </Select>
      <ChoiceGroup
        label={t("studio.timeGuide")}
        value={model.preferredTime}
        onChange={model.setPreferredTime}
        disabled={!selected}
        options={[
          { value: "", label: t("studio.noGuide") },
          { value: "morning", label: t("studio.morning"), content: t("assembly.morning") },
          { value: "afternoon", label: t("studio.afternoon"), content: t("assembly.afternoon") },
        ]}
      />
      <Button
        variant="secondary"
        disabled={!selected}
        onClick={() => model.setRecommendations(true)}
      >
        {t("commands.recommend")}
      </Button>
      <NavigationButton
        size="default"
        aria-label={t(moving ? "studio.cancelMove" : "studio.clearSelection")}
        disabled={!selected}
        onClick={() => {
          model.setMoving(null);
          model.setAssignmentId("");
        }}
      >
        {t(moving ? "studio.cancelMove" : "studio.clearSelection")}
      </NavigationButton>
    </fieldset>
  );
}
