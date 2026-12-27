import type { CyclePhase } from "../cycle";
import type { useCycleSequence } from "../hooks/useCycleSequence";

import {
  Button,
  Input,
  i18n as moduleI18n,
  Select,
  useTranslation as useModuleTranslation,
} from "@bod/core";

type Model = Pick<
  ReturnType<typeof useCycleSequence>,
  "phases" | "tone" | "locked" | "save" | "change" | "weeks"
>;

export function CyclePhaseTrack({ model }: { model: Model }) {
  useModuleTranslation("timetable");
  const { phases, tone, locked, save, change, weeks } = model;
  return (
    <div className="visual-cycle-track">
      {phases.map((phase, index) => (
        <div
          key={phase.key}
          className="visual-phase visual-cycle-step"
          data-tone={tone(phase.weekId)}
        >
          <p className="ui-eyebrow mb-3">
            {moduleI18n.t("timetable:copy.step")}
            {index + 1}
          </p>
          <Select
            label={moduleI18n.t("timetable:copy.timetablePattern")}
            value={phase.weekId}
            disabled={locked || save.isPending}
            onValueChange={(value) =>
              change(
                phases.map((item) => (item.key === phase.key ? { ...item, weekId: value } : item)),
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
            className="mt-3"
            label={moduleI18n.t("timetable:copy.consecutiveWeeks")}
            type="number"
            min={1}
            step={1}
            value={phase.duration || ""}
            disabled={locked || save.isPending}
            onChange={(event) =>
              change(
                phases.map((item) =>
                  item.key === phase.key ? { ...item, duration: Number(event.target.value) } : item,
                ),
              )
            }
          />
          {!locked && (
            <div className="mt-3 flex flex-wrap gap-1">
              <Button
                variant="secondary"
                size="sm"
                aria-label={moduleI18n.t("timetable:copy.moveStepLeft", { value0: index + 1 })}
                disabled={index === 0 || save.isPending}
                onClick={() => {
                  const next = [...phases];
                  [next[index - 1], next[index]] = [phase, phases[index - 1] as CyclePhase];
                  change(next);
                }}
              >
                {"←"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={save.isPending}
                onClick={() => change(phases.filter((item) => item.key !== phase.key))}
              >
                {moduleI18n.t("timetable:copy.remove2")}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
