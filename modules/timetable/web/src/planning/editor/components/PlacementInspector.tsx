import type { Row } from "@bod/core";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  Button,
  ChoiceGroup,
  Dialog,
  DialogActions,
  ErrorState,
  patchRow,
  RowActions,
  Stack,
  SupportingText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";

import { LessonFacts } from "../../../grid/components/LessonFacts";
import { placementBlock } from "../placements";
import { placementIssues } from "../validation";
import { PlacementIssues } from "./PlacementIssues";
import { PlacementRoomSelect } from "./PlacementRoomSelect";
import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;

export function PlacementInspector({
  model,
  onSwap,
}: {
  model: Model;
  onSwap?: (row: Row) => void;
}) {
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
  const { linked, locked: linkedLocked } = placementBlock(
    model.entries,
    model.assignments,
    model.planning.rows("teaching_block_members"),
    inspected,
    model.slots,
  );
  const close = () => model.setInspectedId("");
  return (
    <Dialog
      open
      size="compact"
      title={subject(inspectedAssignment)}
      onClose={close}
      showCancel
      busy={toggleLock.isPending}
    >
      <Stack>
        <Stack spacing="related">
          <PlacementTerms
            model={model}
            rows={[inspected]}
            includeRoom={false}
            weeks={model.weeks.length > 1 ? model.weeks : undefined}
          />
          <LessonFacts
            group={<ValueText>{group(inspectedAssignment)}</ValueText>}
            room={
              <ValueText>
                {inspected.room_id
                  ? name(inspected.room_id, "rooms", t("studio.room"))
                  : t("detail.noRoom")}
              </ValueText>
            }
            teacher={
              <ValueText>
                {name(inspectedAssignment.teacher_id, "users", t("studio.teacher"))}
              </ValueText>
            }
          />
        </Stack>
        {inspected.is_locked && <Badge kind="locked">{t("studio.locked")}</Badge>}
        {linked.size > 1 && (
          <SupportingText>{t("placement.linkedCount", { count: linked.size })}</SupportingText>
        )}
        {linkedLocked && !inspected.is_locked ? (
          <SupportingText tone="warning" role="status">
            {t("placement.blockLocked")}
          </SupportingText>
        ) : (
          writable && (
            <SupportingText>
              {t(inspected.is_locked ? "studio.unlockBeforeEditing" : "studio.inspectorHint")}
            </SupportingText>
          )
        )}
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
                        ...(onSwap
                          ? [
                              {
                                label: t("swap.action"),
                                disabled: linkedLocked || toggleLock.isPending,
                                onClick: () => {
                                  close();
                                  onSwap(inspected);
                                },
                              },
                            ]
                          : []),
                        {
                          label: t("commands.lock"),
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
              {!inspected.is_locked && (
                <Button
                  disabled={linkedLocked || toggleLock.isPending}
                  onClick={() => {
                    model.setMoving(inspected);
                    close();
                  }}
                >
                  {t("studio.move")}
                </Button>
              )}
            </div>
          </DialogActions>
        )}
      </Stack>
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
      <PlacementRoomSelect
        entry={{
          teaching_assignment_id: selected?.id,
          timetable_version_id: model.version.id,
          room_id: roomId,
        }}
        entries={model.entries}
        assignments={model.assignments}
        context={model.context}
        available={model.planning.available("rooms")}
        disabled={!selected || !!moving}
        label={t("studio.roomChoice")}
        onChange={model.setRoomId}
      />
      <ChoiceGroup
        variant="filter"
        layout="scroll"
        label={t("studio.timeGuide")}
        value={model.preferredTime}
        onChange={model.setPreferredTime}
        disabled={!selected}
        options={[
          { value: "", label: t("studio.noGuide"), content: t("studio.anyTime") },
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
    </fieldset>
  );
}
