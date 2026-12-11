import type { ReactNode } from "react";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Badge,
  BadgeGroup,
  Checkbox,
  ChoiceGroup,
  Input,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { teacherSurname } from "../../../grid/names";
import { assignmentProgress } from "../model";
import { PlacementTerms } from "./PlacementTerms";

type Model = ReturnType<typeof useTimetableStudio>;

function AssignmentChoices({ model }: { model: Model }) {
  const { t } = useTranslation("timetable");
  const { week, selected, data, subject, group, name } = model;
  const [offset, setOffset] = useState(0);
  const pageSize = 8;
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.ceil(model.backlog.length / pageSize) - 1) * pageSize,
  );
  if (!week) return null;
  return (
    <div className="ui-stack gap-3">
      <Input
        label={t("studio.search")}
        placeholder={t("studio.searchHint")}
        value={model.search}
        onChange={(event) => {
          model.setSearch(event.target.value);
          setOffset(0);
        }}
      />
      <Checkbox
        label={t("studio.remainingOnly")}
        checked={model.remainingOnly}
        onChange={(event) => {
          model.setRemainingOnly(event.target.checked);
          setOffset(0);
        }}
      />
      <ChoiceGroup
        label={t("studio.backlogTitle")}
        layout="list"
        value={String(selected?.id ?? "")}
        onChange={(id) => {
          model.setAssignmentId(id);
          model.setMoving(null);
          model.setInspectedId("");
          model.setRoomId("");
          model.setPreferredTime("");
        }}
        options={model.backlog.slice(pageOffset, pageOffset + pageSize).map((assignment) => {
          const progress = assignmentProgress(assignment.id, week.id, data.workloads);
          const teacher = name(assignment.teacher_id, "users", t("studio.teacher"));
          return {
            value: String(assignment.id),
            label: t("studio.assignmentLabel", {
              subject: subject(assignment),
              group: group(assignment),
              teacher,
            }),
            content: (
              <span className="ui-stack gap-1">
                <span className="text-sm font-semibold">{subject(assignment)}</span>
                <BadgeGroup>
                  <Badge kind="group">{group(assignment)}</Badge>
                  <Badge kind="person" title={teacher}>
                    {teacherSurname(teacher)}
                  </Badge>
                </BadgeGroup>
                <BadgeGroup>
                  <ValueText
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
                      : progress.remaining === 0
                        ? t("studio.allPlaced")
                        : t((progress.remaining ?? 0) < 0 ? "studio.excess" : "studio.remaining", {
                            count: Math.abs(progress.remaining ?? 0),
                          })}
                  </ValueText>
                </BadgeGroup>
              </span>
            ),
          };
        })}
      />
      {model.backlog.length > pageSize && (
        <Pagination
          offset={pageOffset}
          pageSize={pageSize}
          count={model.backlog.slice(pageOffset, pageOffset + pageSize).length}
          total={model.backlog.length}
          onChange={setOffset}
        />
      )}
      {!model.backlog.length && (
        <div className="ui-stack gap-3" role="status">
          <p className="text-sm text-(--color-muted-foreground)">
            {t(model.backlogComplete ? "studio.completeBacklog" : "studio.emptyBacklog")}
          </p>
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
    </div>
  );
}

export function TeachingBacklog({
  model,
  toolbar,
  footer,
}: {
  model: Model;
  toolbar?: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation("timetable");
  if (!model.week) return null;
  return (
    <Panel className="ui-stack gap-3 planner-backlog">
      <PanelHeader
        title={t(model.moving ? "studio.movingTitle" : "studio.backlogTitle")}
        description={
          model.moving && model.selected ? model.label(model.selected) : t("assembly.manualHint")
        }
      />
      {toolbar}
      {model.moving ? (
        <div className="ui-stack">
          <PlacementTerms model={model} rows={[model.moving]} />
          <p role="status">{t("studio.movingHint")}</p>
          <NavigationButton
            size="default"
            aria-label={t("studio.cancelMove")}
            onClick={model.clearSelection}
          >
            {t("studio.cancelMove")}
          </NavigationButton>
        </div>
      ) : (
        <AssignmentChoices
          key={`${model.groupId}:${model.teacherId}:${model.week.id}`}
          model={model}
        />
      )}
      {footer}
    </Panel>
  );
}
