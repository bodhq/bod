import { Button, RowActions, SelectionBar } from "@bod/core";
import { useState } from "react";

import { TimetableGrid } from "../src/grid/components/TimetableGrid";
import { TimetableLesson } from "../src/grid/components/TimetableLesson";
import "../src/i18n";
import { BellDay } from "../src/preparation/bells/components/BellDay";
import { BellScheduleRow } from "../src/preparation/bells/components/BellSchedules";
import { LockedPlanNotice } from "../src/preparation/components/LockedPlanNotice";
import { PreparationOverview } from "../src/preparation/components/PreparationOverview";
import { CyclePreview } from "../src/preparation/cycles/components/CyclePreview";
import { LessonSearch } from "../src/schedule/components/LessonSearch";
import { ScheduleBar } from "../src/schedule/components/ScheduleBar";
import { ScheduleLessonSummary } from "../src/schedule/components/ScheduleLessonSummary";
import "../src/schedule/workspace.css";
import { phases, steps } from "../src/workspace/planner-navigation";
import "../src/workspace/visuals.css";
import { anchor, lesson } from "./lesson";

const copy = {
  bells: "Test bells",
  menuA: "Menu A",
  menuB: "Menu B",
  note: "Test",
  summary: "Vybráno 2",
  clear: "Zrušit výběr",
  edit: "Upravit hodiny",
  schedule: "Rozvrh",
  monday: "Pondělí",
  tuesday: "Úterý",
  export: "Export",
};
const periods = [
  { id: "1", start: "08:00", end: "08:45", position: 1 },
  { id: "2", start: "08:55", end: "09:40", position: 2 },
];
const days = [
  { id: anchor, label: copy.monday, current: true },
  { id: "2026-09-08", label: copy.tuesday },
];

export default function VisualExamples() {
  const [view, setView] = useState<"day" | "week">("week");
  const [step, setStep] = useState("");
  const [selected, setSelected] = useState(true);
  return (
    <main className="ui-stack">
      <div
        hidden
        data-phases={JSON.stringify(phases.map((p) => p.ids))}
        data-steps={JSON.stringify(steps.map((s) => s.id))}
      />
      <LockedPlanNotice onPrepare={setStep} />
      <output hidden={!step} data-step={step}>
        {step}
      </output>
      <PreparationOverview onPrepare={setStep} />
      <CyclePreview
        model={{
          valid: true,
          dirty: false,
          anchor,
          phases: ["A", "B"].map((weekId) => ({ key: weekId, weekId, duration: 1 })),
          code: (id) => String(id),
        }}
      />
      <BellDay slots={periods.map((p) => ({ ...p, start_time: p.start, end_time: p.end }))} />
      {selected && (
        <SelectionBar
          summary={copy.summary}
          clearLabel={copy.clear}
          onClear={() => setSelected(false)}
        >
          <Button>{copy.edit}</Button>
        </SelectionBar>
      )}
      <div className="timetable-workspace">
        <TimetableGrid
          workspace
          dated
          label={copy.schedule}
          days={days}
          periods={periods}
          view={view}
          onViewChange={(value) => setView(value === "day" ? "day" : "week")}
          controls={(daily, mode) => (
            <ScheduleBar
              daily={daily}
              mode={mode}
              date={anchor}
              regular={false}
              changes={null}
              search={(close) => (
                <LessonSearch
                  prioritizeToday
                  lessons={[
                    {
                      ...lesson,
                      timetable_entry_id: "next",
                      subject_name: "Fyzika",
                      starts_at: `${anchor}T08:55:00+02:00`,
                      ends_at: `${anchor}T09:40:00+02:00`,
                    },
                    lesson,
                  ]}
                  onChoose={(item) => {
                    setStep(item.subject_name);
                    close();
                  }}
                  status={() => undefined}
                />
              )}
              actions={<Button>{copy.export}</Button>}
              printAction={null}
            />
          )}
          renderCell={(day, period) =>
            day.id === anchor && period.position === 1 ? (
              <TimetableLesson
                title={lesson.subject_name}
                code={lesson.subject_code}
                teacher={lesson.teacher_name}
                group={lesson.group_name}
                room={lesson.room_code}
                detail={<ScheduleLessonSummary lesson={lesson} recordedRoom="108" />}
              />
            ) : null
          }
        />
      </div>
      <ul className="ui-plain-list" aria-label={copy.bells}>
        <BellScheduleRow
          row={{ name: "A" }}
          open={() => setStep("A")}
          menu={
            <RowActions
              label={copy.menuA}
              actions={[{ label: copy.edit, onClick: () => setStep("A") }]}
            />
          }
          slots={[]}
        />
        <BellScheduleRow
          row={{ name: "B", frozen_at: anchor, description: copy.note }}
          open={() => setStep("B")}
          menu={
            <RowActions
              label={copy.menuB}
              actions={[{ label: copy.edit, onClick: () => setStep("B") }]}
            />
          }
          slots={periods.map((p) => ({ ...p, start_time: p.start, end_time: p.end }))}
        />
      </ul>
    </main>
  );
}
