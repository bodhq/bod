import type { useCycleSequence } from "../useCycleSequence";

import {
  dateLabel,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  useTranslation as useModuleTranslation,
} from "@bod/core";

import { cyclePreview } from "../cycle";

type Model = Pick<
  ReturnType<typeof useCycleSequence>,
  "dirty" | "valid" | "anchor" | "phases" | "tone" | "code"
>;
export function CyclePreview({ model }: { model: Model }) {
  useModuleTranslation("timetable");
  const { dirty, valid, anchor, phases, tone, code } = model;
  return (
    <Panel className="ui-stack xl:sticky xl:top-4">
      <PanelHeader
        level="h3"
        title={
          <>
            <span className="visual-step-number">{3}</span>
            {moduleI18n.t("timetable:copy.repetitionPreview")}
          </>
        }
        description={moduleI18n.t("timetable:copy.theFirstMondayOfEachWeekSet", {
          value0: dirty
            ? moduleI18n.t("timetable:copy.unsavedSettingsPreview")
            : moduleI18n.t("timetable:copy.savedRepetitionPreview"),
        })}
      />
      {valid ? (
        <section
          className="visual-ribbon visual-cycle-preview"
          aria-label={moduleI18n.t("timetable:copy.twelveWeekPreview")}
        >
          {cyclePreview(anchor, phases).map((item) => (
            <div key={item.date} className="visual-phase" data-tone={tone(item.weekId ?? "")}>
              <span className="text-xs text-(--color-muted-foreground)">
                {dateLabel(item.date)}
              </span>
              <strong className="mt-2 text-2xl">{code(item.weekId ?? "")}</strong>
            </div>
          ))}
        </section>
      ) : (
        <p className="text-sm text-(--color-muted-foreground)">
          {moduleI18n.t("timetable:copy.arrangeTheRepeatingSequenceAndChooseThe")}
        </p>
      )}
    </Panel>
  );
}
