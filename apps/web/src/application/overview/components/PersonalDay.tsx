"use client";

import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel } from "@/core/ui/layout/Panel";
import { ChildPicker } from "@/modules/classbook/components/ChildPicker";

import { usePersonalDay } from "../hooks/usePersonalDay";
import { PersonalAttendance } from "./PersonalAttendance";
import { PersonalSchedule } from "./PersonalSchedule";

export function PersonalDay() {
  const model = usePersonalDay();
  const { parent, children, student, setSelected, can } = model;
  if (parent && !can("classbook.read"))
    return (
      <Panel>
        <EmptyState
          title="Přehled dítěte není dostupný"
          description="Požádejte správce školy o přístup k přehledu dítěte."
        />
      </Panel>
    );
  if (parent && children.isPending) return <LoadingState>Načítám děti…</LoadingState>;
  if (parent && children.isError)
    return (
      <ErrorState
        title="Děti se nepodařilo načíst"
        error={children.error}
        onRetry={() => children.refetch()}
      />
    );
  if (!student)
    return (
      <Panel>
        <EmptyState
          title="K účtu není připojené žádné dítě"
          description="Propojení může nastavit správce školy."
        />
      </Panel>
    );
  return (
    <div className="ui-stack">
      {parent && (
        <Panel>
          <ChildPicker value={student} query={children} onChange={setSelected} />
        </Panel>
      )}
      <div className="dashboard-columns">
        <PersonalSchedule model={model} />
        <PersonalAttendance model={model} />
      </div>
      {!can("timetable.read") && !can("classbook.read") && (
        <Panel>
          <EmptyState
            title="Pro váš účet zatím není dostupný školní přehled"
            description="Přístup k rozvrhu a docházce přiděluje správce školy."
          />
        </Panel>
      )}
    </div>
  );
}
