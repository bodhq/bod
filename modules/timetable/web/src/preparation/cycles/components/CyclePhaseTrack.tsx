import type { useCycleSequence } from "../hooks/useCycleSequence";

import {
  Button,
  Input,
  i18n as moduleI18n,
  Select,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

type Model = Pick<
  ReturnType<typeof useCycleSequence>,
  "phases" | "locked" | "save" | "change" | "weeks"
>;

export function CyclePhaseTrack({ model }: { model: Model }) {
  useModuleTranslation("timetable");
  const { phases, locked, save, change, weeks } = model;
  function move(index: number, offset: -1 | 1) {
    const target = index + offset;
    const phase = phases[index];
    if (!phase || !phases[target] || locked || save.isPending) return;
    const next = [...phases];
    next.splice(index, 1);
    next.splice(target, 0, phase);
    change(next);
  }
  return (
    <div className="visual-cycle-track">
      {phases.map((phase, index) => (
        <div key={phase.key} className="ui-data-group visual-cycle-step">
          <div className="page-actions">
            <strong>
              {moduleI18n.t("timetable:copy.step")}
              {index + 1}
            </strong>
            {!locked && (
              <>
                {([-1, 1] as const).map((offset) => {
                  const Icon = offset < 0 ? ArrowUp : ArrowDown;
                  const label = moduleI18n.t(
                    offset < 0 ? "timetable:copy.moveStepEarlier" : "timetable:copy.moveStepLater",
                    { value0: index + 1 },
                  );
                  return (
                    <Button
                      key={offset}
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={label}
                      disabled={!phases[index + offset] || save.isPending}
                      onClick={() => move(index, offset)}
                    >
                      <Icon aria-hidden size={16} />
                    </Button>
                  );
                })}
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={moduleI18n.t("timetable:cycle.removeStep", { count: index + 1 })}
                  title={moduleI18n.t("timetable:copy.remove2")}
                  disabled={save.isPending || phases.length === 1}
                  onClick={() => change(phases.filter((item) => item.key !== phase.key))}
                >
                  <Trash2 aria-hidden size={16} />
                </Button>
              </>
            )}
          </div>
          <div className="cycle-fields">
            <Select
              label={moduleI18n.t("timetable:copy.timetablePattern")}
              value={phase.weekId}
              disabled={locked || save.isPending}
              onValueChange={(value) =>
                change(
                  phases.map((item) =>
                    item.key === phase.key ? { ...item, weekId: value } : item,
                  ),
                )
              }
            >
              {weeks.map((week) => (
                <option key={String(week.id)} value={String(week.id)}>
                  {moduleI18n.t("timetable:copy.week")}
                  {String(week.code)}
                </option>
              ))}
            </Select>
            <Input
              label={moduleI18n.t("timetable:copy.consecutiveWeeks")}
              type="number"
              min={1}
              max={52}
              required
              error={
                !Number.isInteger(phase.duration) || phase.duration < 1 || phase.duration > 52
                  ? moduleI18n.t("timetable:cycle.invalidDuration")
                  : undefined
              }
              step={1}
              value={phase.duration || ""}
              disabled={locked || save.isPending}
              onChange={(event) =>
                change(
                  phases.map((item) =>
                    item.key === phase.key
                      ? { ...item, duration: Number(event.target.value) }
                      : item,
                  ),
                )
              }
            />
          </div>
        </div>
      ))}
    </div>
  );
}
