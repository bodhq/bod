"use client";

import { useState } from "react";

import { ButtonLink } from "@/core/ui/actions/Button";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel } from "@/core/ui/layout/Panel";

import { useSchoolLandscape } from "../hooks/useSchoolLandscape";

const destinations: Record<string, { label: string; href: string }> = {
  school_years: { label: "Školní roky", href: "/app/school?evidence=school_years" },
  classes: { label: "Třídy", href: "/app/school?evidence=classes" },
  teaching_groups: { label: "Výukové skupiny", href: "/app/school?evidence=teaching_groups" },
  rooms: { label: "Učebny", href: "/app/rooms" },
  room_types: { label: "Typy učeben", href: "/app/rooms?evidence=rooms" },
  teaching_plans: { label: "Plány výuky", href: "/app/timetable?view=manage" },
};
function SchoolLandscapeData() {
  const { allowed, queries } = useSchoolLandscape();
  if (!allowed.length) return null;
  return (
    <div className="ui-stack">
      <p>Celkové počty napříč školními roky.</p>
      <ul className="dashboard-list">
        {allowed.map((id, index) => {
          const query = queries[index];
          const destination = destinations[id];
          if (!query || !destination) return null;
          return (
            <li key={id} className="dashboard-row">
              <div className="dashboard-record">
                <h3>{destination.label}</h3>
                {query.isPending ? (
                  <LoadingState>Načítám počet…</LoadingState>
                ) : query.isError ? (
                  <ErrorState
                    title="Počet se nepodařilo načíst"
                    error={query.error}
                    onRetry={() => query.refetch()}
                  />
                ) : (
                  <p>
                    Počet záznamů: <strong>{query.data?.length ?? 0}</strong>
                  </p>
                )}
              </div>
              <ButtonLink href={destination.href}>Otevřít</ButtonLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SchoolLandscape() {
  const [open, setOpen] = useState(false);
  return (
    <Panel
      as="details"
      className="dashboard-disclosure"
      onToggle={(event) => {
        if (event.currentTarget instanceof HTMLDetailsElement) setOpen(event.currentTarget.open);
      }}
    >
      <summary>Evidence školy</summary>
      {open && <SchoolLandscapeData />}
    </Panel>
  );
}
