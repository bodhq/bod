import type { Row } from "@bod/core";
import type { PreferenceDefault } from "../api";
import type { PreferenceCode } from "../options";

import {
  Badge,
  CreateButton,
  clampPageOffset,
  ItemTitle,
  MoreRows,
  RowActions,
  Stack,
  SupportingText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { RuleSummary } from "./RuleSummary";

export function RuleCard({
  code,
  definition,
  rows,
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
  const start = clampPageOffset(offset, rows.length, 5);
  const page = rows.slice(0, start + 5);
  const title = t(`priority.${code}`);
  const add = writable && canAdd && (
    <CreateButton variant="secondary" disabled={busy} onClick={onAdd}>
      {t(
        !rows.length
          ? "priority.configure"
          : addTeacherLunch
            ? "priority.addTeacherLunch"
            : "commands.addRule",
      )}
    </CreateButton>
  );
  return (
    <section className="planner-rule-card" aria-label={title}>
      <Stack spacing="label">
        <ItemTitle>{title}</ItemTitle>
        {rows.length ? add : <SupportingText>{t(`priority.visual.empty.${code}`)}</SupportingText>}
      </Stack>
      {rows.length ? (
        <Stack spacing="compact">
          <ul className="ui-plain-list">
            {page.map((row) => {
              const parameters = (row.parameters ?? {}) as Row;
              const scope = ruleName(row);
              const enabled = Number(row.weight) > 0;
              return (
                <li key={String(row.id)} className="planner-rule-instance">
                  <Stack spacing="label">
                    <ValueGroup>
                      <Badge kind="status" variant="plain" tone={enabled ? "success" : "neutral"}>
                        {t(enabled ? "priority.visual.enabled" : "priority.disabled")}
                      </Badge>
                      {enabled && definition.enforcement === "preference" && (
                        <ValueText>
                          {t("priority.enabled", { weight: Number(row.weight) })}
                        </ValueText>
                      )}
                    </ValueGroup>
                    {definition.requires_target ||
                    parameters.group_id ||
                    (code === "lunch_break" && !enabled) ? (
                      <strong>{scope}</strong>
                    ) : null}
                    <SupportingText>
                      {enabled ? (
                        <RuleSummary code={code} parameters={parameters} roomName={roomName} />
                      ) : (
                        t("priority.visual.disabledHint")
                      )}
                    </SupportingText>
                  </Stack>
                  <RowActions
                    label={[title, scope].join(", ")}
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
                </li>
              );
            })}
          </ul>
          {rows.length > 5 && (
            <MoreRows offset={start} total={rows.length} pageSize={5} onChange={setOffset} />
          )}
        </Stack>
      ) : (
        <div className="planner-rule-instance">
          <Badge kind="status" variant="plain">
            {t("priority.notConfigured")}
          </Badge>
          {add}
        </div>
      )}
    </section>
  );
}
