import type { Row } from "@bod/core";
import type { PreferenceDefault } from "../api";
import type { PreferenceCode } from "../options";

import {
  Badge,
  Button,
  Pagination,
  Panel,
  PanelHeader,
  RowActions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { RuleVisual } from "./RuleVisual";

export function RuleCard({
  code,
  definition,
  rows,
  slots,
  writable,
  busy,
  canAdd,
  addTeacherLunch,
  onAdd,
  onEdit,
  onRemove,
  ruleName,
  roomName,
}: {
  code: PreferenceCode;
  definition: PreferenceDefault;
  rows: Row[];
  slots: Row[];
  writable: boolean;
  busy: boolean;
  canAdd: boolean;
  addTeacherLunch: boolean;
  onAdd: () => void;
  onEdit: (row: Row) => void;
  onRemove: (row: Row) => void;
  ruleName: (row: Row) => string;
  roomName: (id: string) => string;
}) {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 5) * 5));
  const page = rows.slice(start, start + 5);
  return (
    <Panel className="ui-stack planner-rule-card">
      <PanelHeader
        level="h3"
        title={t(`priority.${code}`)}
        context={
          <Badge kind="status">
            {t(
              definition.enforcement === "required" ? "priority.required" : "priority.preferences",
            )}
          </Badge>
        }
        actions={
          writable &&
          canAdd &&
          rows.length > 0 && (
            <Button variant="secondary" disabled={busy} onClick={onAdd}>
              {t(addTeacherLunch ? "priority.addTeacherLunch" : "commands.addRule")}
            </Button>
          )
        }
      />
      {rows.length ? (
        <>
          <ul className="ui-plain-list">
            {page.map((row) => {
              const p = (row.parameters ?? {}) as Row;
              const scope =
                ["minimize_gaps", "avoid_late_ends", "minimize_transfers"].includes(code) &&
                p.scope === "both"
                  ? t("priority.scope.both")
                  : ["minimize_gaps", "avoid_late_ends", "minimize_transfers"].includes(code) &&
                      p.scope === "student"
                    ? t("priority.scope.student")
                    : ["minimize_gaps", "avoid_late_ends", "minimize_transfers"].includes(code) &&
                        p.scope === "teacher"
                      ? t("priority.scope.teacher")
                      : ruleName(row);
              const enabled = Number(row.weight) > 0;
              return (
                <li key={String(row.id)} className="planner-rule-instance">
                  <h4>{scope}</h4>
                  {enabled ? (
                    <RuleVisual code={code} parameters={p} slots={slots} roomName={roomName} />
                  ) : (
                    <p>{t("priority.visual.disabledHint")}</p>
                  )}
                  <div className="planner-rule-footer">
                    <ValueGroup>
                      <ValueText>
                        {t(enabled ? "priority.visual.enabled" : "priority.disabled")}
                      </ValueText>
                      {enabled && definition.enforcement === "preference" && (
                        <ValueText>
                          {t("priority.enabled", { weight: Number(row.weight) })}
                        </ValueText>
                      )}
                    </ValueGroup>
                    <RowActions
                      label={t(`priority.${code}`)}
                      primary={{
                        label: t(writable ? "commands.editRule" : "priority.visual.open"),
                        onClick: () => onEdit(row),
                        disabled: busy,
                      }}
                      actions={
                        writable && (enabled || definition.requires_target)
                          ? [
                              {
                                label: t(
                                  definition.requires_target
                                    ? "commands.removeRule"
                                    : "priority.disableRule",
                                ),
                                tone: "danger",
                                disabled: busy,
                                onClick: () => onRemove(row),
                              },
                            ]
                          : []
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {rows.length > 5 && (
            <Pagination
              offset={start}
              count={page.length}
              total={rows.length}
              pageSize={5}
              onChange={setOffset}
            />
          )}
        </>
      ) : (
        <div className="ui-stack">
          <p>{t(`priority.visual.empty.${code}`)}</p>
          <ValueText>{t("priority.notConfigured")}</ValueText>
          {writable && (
            <div className="page-actions">
              <Button variant="secondary" disabled={busy || !canAdd} onClick={onAdd}>
                {t("priority.configure")}
              </Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
