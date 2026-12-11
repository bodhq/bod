import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  Button,
  ChoiceGroup,
  DetailList,
  Dialog,
  DialogActions,
  ErrorState,
  NavigationButton,
  patchRow,
  RowActions,
  rowLabel,
  Select,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";

import { movingBlockEntries } from "../placements";
import { placementIssues } from "../validation";
import { PlacementIssues } from "./PlacementIssues";
import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;

export function PlacementInspector({ model }: { model: Model }) {
  const { t } = useTranslation("timetable");
  const { inspected, inspectedAssignment, subject, group, name, writable } = model;
  const toggleLock = useMutation({
    mutationFn: async () => {
      if (!inspected) return;
      await patchRow(model.resource, inspected, { is_locked: !inspected.is_locked });
      await model.refresh();
    },
  });
  if (!inspected || !inspectedAssignment) return null;
  const linked = new Set(
    movingBlockEntries(
      model.entries,
      model.assignments,
      model.planning.rows("teaching_block_members"),
      inspected,
      model.slots,
    ),
  );
  const linkedLocked = model.entries.some((row) => linked.has(String(row.id)) && row.is_locked);
  const close = () => model.setInspectedId("");
  return (
    <Dialog
      open
      title={subject(inspectedAssignment)}
      description={
        writable
          ? t(inspected.is_locked ? "studio.unlockBeforeEditing" : "studio.inspectorHint")
          : undefined
      }
      onClose={close}
      showCancel
      busy={toggleLock.isPending}
    >
      <div className="ui-stack">
        {inspected.is_locked && <Badge kind="locked">{t("studio.locked")}</Badge>}
        {linked.size > 1 && <p>{t("placement.linkedCount", { count: linked.size })}</p>}
        {linkedLocked && !inspected.is_locked && <p role="status">{t("placement.blockLocked")}</p>}
        <DetailList
          items={[
            { key: "group", label: t("studio.group"), value: group(inspectedAssignment) },
            {
              key: "teacher",
              label: t("studio.teacher"),
              value: name(inspectedAssignment.teacher_id, "users", t("studio.teacher")),
            },
            {
              key: "week",
              label: t("studio.week"),
              value: model.weeks.find((row) => row.id === inspected.cycle_week_id)?.code ?? "—",
            },
            {
              key: "time",
              label: t("placement.period"),
              value: <PlacementTerms model={model} rows={[inspected]} includeRoom={false} />,
            },
            {
              key: "room",
              label: t("studio.room"),
              value: inspected.room_id
                ? name(inspected.room_id, "rooms", t("studio.room"))
                : t("studio.noRoom"),
            },
          ]}
        />
        <PlacementIssues
          issues={placementIssues(inspected, model.entries, model.assignments, model.context)}
        />
        {toggleLock.isError && <ErrorState error={toggleLock.error} />}
        {writable && (
          <DialogActions>
            <div className="form-actions">
              <RowActions
                label={subject(inspectedAssignment)}
                primary={
                  inspected.is_locked
                    ? {
                        label: t("commands.unlock"),
                        disabled: toggleLock.isPending,
                        isLoading: toggleLock.isPending,
                        onClick: () => toggleLock.mutate(),
                      }
                    : {
                        label: t("studio.editLesson"),
                        disabled: toggleLock.isPending,
                        onClick: () => {
                          close();
                          model.setEditor({ initial: inspected, existing: inspected });
                        },
                      }
                }
                actions={
                  inspected.is_locked
                    ? []
                    : [
                        {
                          label: t(inspected.is_locked ? "commands.unlock" : "commands.lock"),
                          disabled: toggleLock.isPending,
                          isLoading: toggleLock.isPending,
                          onClick: () => toggleLock.mutate(),
                        },
                        {
                          label: t("studio.remove"),
                          tone: "danger",
                          disabled: linkedLocked || toggleLock.isPending,
                          onClick: () =>
                            model.confirm({
                              title: t("studio.removeTitle"),
                              description:
                                linked.size > 1
                                  ? t("placement.removeLinked", { count: linked.size })
                                  : t("studio.removeHint"),
                              confirmLabel: t("studio.remove"),
                              destructive: true,
                              onConfirm: async () => {
                                model.reviewRows([], [...linked]);
                                close();
                              },
                            }),
                        },
                      ]
                }
              />
              <Button
                disabled={linkedLocked || toggleLock.isPending}
                onClick={() => {
                  model.setMoving(inspected);
                  close();
                }}
              >
                {t("studio.move")}
              </Button>
            </div>
          </DialogActions>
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
        onClick={model.clearSelection}
      >
        {t(moving ? "studio.cancelMove" : "studio.clearSelection")}
      </NavigationButton>
    </fieldset>
  );
}
