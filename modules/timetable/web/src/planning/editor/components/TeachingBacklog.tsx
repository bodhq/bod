import type { useLessonDrag } from "../hooks/useLessonDrag";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  ChoiceGroup,
  clampPageOffset,
  DragHandle,
  Input,
  MoreRows,
  NavigationButton,
  PanelHeader,
  Stack,
  SupportingText,
  Tooltip,
  useTranslation,
  ValueText,
} from "@bod/core";
import { X } from "lucide-react";
import { useState } from "react";

import { teacherSurname } from "../../../grid/names";
import { PlacementTools } from "./PlacementInspector";
import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;

type Props = { model: Model; onChoose: () => void; drag: ReturnType<typeof useLessonDrag> };

function AssignmentChoices({ model, onChoose, drag }: Props) {
  const { t } = useTranslation("timetable");
  const { week, selected, subject, group, name } = model;
  const [offset, setOffset] = useState(0);
  const pageSize = 8;
  const pageOffset = clampPageOffset(offset, model.backlog.length, pageSize);
  if (!week) return null;
  if (model.noPendingPeriods) {
    return (
      <Stack spacing="related">
        <SupportingText>
          {t(
            model.excess || model.unset
              ? "studio.checkHours"
              : model.required === 0
                ? "studio.weekOff"
                : "studio.completeBacklog",
          )}
        </SupportingText>
        <NavigationButton
          size="default"
          aria-label={t("studio.showAllAssignments")}
          onClick={() => model.setRemainingOnly(false)}
        >
          {t("studio.showAllAssignments")}
        </NavigationButton>
      </Stack>
    );
  }
  return (
    <Stack spacing="compact">
      <div className="ui-pane-filters">
        {(model.search || model.visibleAssignments.length > pageSize) && (
          <Input
            aria-label={t("studio.search")}
            type="search"
            placeholder={t("studio.searchHint")}
            value={model.search}
            onChange={(event) => {
              model.setSearch(event.target.value);
              setOffset(0);
            }}
          />
        )}
        <ChoiceGroup
          variant="filter"
          layout="grid"
          stretch
          label={t("studio.assignmentPane")}
          value={model.remainingOnly ? "pending" : "all"}
          options={[
            { value: "pending", label: t("studio.pendingAssignments", { count: model.remaining }) },
            { value: "all", label: t("studio.allAssignments") },
          ]}
          onChange={(value) => {
            model.setRemainingOnly(value === "pending");
            setOffset(0);
          }}
        />
      </div>
      <ChoiceGroup
        label={t("studio.backlogTitle")}
        layout="list"
        onDragPointerDown={drag.startAssignment}
        value={String(selected?.id ?? "")}
        onChange={(id) => {
          model.setAssignmentId(id);
          model.setMoving(null);
          model.setInspectedId("");
          model.setRoomId("");
          model.setPreferredTime("");
          onChoose();
        }}
        options={model.backlog.slice(0, pageOffset + pageSize).map((assignment) => {
          const progress = model.progressFor(assignment.id);
          const teacher = name(assignment.teacher_id, "users", t("studio.teacher"));
          return {
            value: String(assignment.id),
            icon: drag.startAssignment && <DragHandle />,
            label: t("studio.assignmentLabel", {
              subject: subject(assignment),
              group: group(assignment),
              teacher,
            }),
            content: (
              <span className="planner-workload">
                <strong>{subject(assignment)}</strong>
                <Tooltip label={teacher}>
                  <span>
                    {group(assignment)}, {teacherSurname(teacher)}
                  </span>
                </Tooltip>
                <ValueText
                  title={
                    progress.remaining !== null && progress.remaining > 0
                      ? t("studio.remaining", { count: progress.remaining })
                      : undefined
                  }
                  tone={
                    progress.required === null
                      ? "warning"
                      : (progress.remaining ?? 0) < 0
                        ? "danger"
                        : progress.remaining === 0
                          ? "success"
                          : "neutral"
                  }
                >
                  {progress.required === null
                    ? t("studio.unknownHours")
                    : (progress.remaining ?? 0) < 0
                      ? t("studio.excess", { count: Math.abs(progress.remaining ?? 0) })
                      : t("studio.placedCount", {
                          placed: progress.placed,
                          required: progress.required,
                        })}
                </ValueText>
              </span>
            ),
          };
        })}
      />
      {model.backlog.length > pageSize && (
        <MoreRows
          offset={pageOffset}
          pageSize={pageSize}
          total={model.backlog.length}
          onChange={setOffset}
        />
      )}
      {!model.backlog.length && (
        <div className="ui-stack" data-compact role="status">
          <SupportingText>{t("studio.emptyBacklog")}</SupportingText>
          {(model.search || model.remainingOnly) && (
            <NavigationButton
              size="default"
              aria-label={t("studio.showAllAssignments")}
              onClick={() => {
                model.setSearch("");
                model.setRemainingOnly(false);
              }}
            >
              {t("studio.showAllAssignments")}
            </NavigationButton>
          )}
        </div>
      )}
    </Stack>
  );
}

export function TeachingBacklog({ model, onChoose, drag }: Props) {
  const { t } = useTranslation("timetable");
  if (!model.week) return null;
  return (
    <div className="ui-stack planner-backlog" data-compact="true">
      {(model.selected || model.moving) && (
        <PanelHeader
          actionLayout="fixed"
          title={t(model.moving ? "studio.movingTitle" : "placement.title")}
          actions={
            !model.moving && (
              <NavigationButton
                title={t("studio.clearSelection")}
                aria-label={t("studio.clearSelection")}
                onClick={model.clearSelection}
              >
                <X size={16} aria-hidden="true" />
              </NavigationButton>
            )
          }
          description={
            model.selected
              ? t("studio.assignmentLabel", {
                  subject: model.subject(model.selected),
                  group: model.group(model.selected),
                  teacher: model.name(model.selected.teacher_id, "users", t("studio.teacher")),
                })
              : undefined
          }
        />
      )}
      {model.moving ? (
        <Stack>
          <PlacementTerms model={model} rows={[model.moving]} />
          <p role="status">{t("studio.movingHint")}</p>
          <NavigationButton
            size="default"
            aria-label={t("studio.cancelMove")}
            onClick={model.clearSelection}
          >
            {t("studio.cancelMove")}
          </NavigationButton>
        </Stack>
      ) : model.selected ? (
        <>
          <ValueText>{t("studio.chooseSlot")}</ValueText>
          <PlacementTools model={model} />
        </>
      ) : (
        <AssignmentChoices
          drag={drag}
          onChoose={onChoose}
          key={`${model.groupId}:${model.teacherId}:${model.week.id}`}
          model={model}
        />
      )}
    </div>
  );
}
