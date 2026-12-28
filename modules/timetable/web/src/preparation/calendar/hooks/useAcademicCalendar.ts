import type { Row } from "@bod/core";

import { recordQueries, today, useRecordCatalog, useWorkspaceRefresh } from "@bod/core";
import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { cyclePhases } from "../../cycles/cycle";

export function useAcademicCalendar({ plan }: { plan: Row }) {
  const { getResource, workflows } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const ids = [
    "teaching_plan_calendar_days",
    "teaching_plan_calendar_weeks",
    "teaching_cycle_weeks",
    "teaching_cycle_steps",
    "school_years",
  ];
  const queries = useQueries({
    queries: ids.map((id) => recordQueries.all(getResource(id))),
  });
  const rows = (index: number) =>
    (queries[index]?.data ?? []).filter((row) => row.teaching_plan_id === plan.id);
  const allDays = queries[0]?.data;
  const days = useMemo(
    () => (allDays ?? []).filter((row) => row.teaching_plan_id === plan.id),
    [allDays, plan.id],
  );
  const weekDates = rows(1),
    weeks = rows(2),
    phases = cyclePhases(rows(3));
  const year = queries[4]?.data?.find((row) => row.id === plan.school_year_id);
  const [requestedMonth, setMonth] = useState("");
  const current = today();
  const start = String(year?.starts_on ?? plan.cycle_anchor_monday ?? current);
  const inYear = current >= start && (!year?.ends_on || current < String(year.ends_on));
  const month = requestedMonth || (inYear ? current : start).slice(0, 7);
  const [editing, setEditing] = useState<{ kind: "day" | "week"; date: string } | null>(null);
  const locked = !!plan.frozen_at;
  const [addingDaysOff, setAddingDaysOff] = useState<"auto" | "manual" | null>(null);
  const [generating, setGenerating] = useState(false);
  const calendarAction = workflows.find((workflow) => workflow.id === "calendar");
  return {
    getResource,
    refresh,
    queries,
    days,
    weekDates,
    weeks,
    phases,
    year,
    month,
    setMonth,
    editing,
    setEditing,
    locked,
    addingDaysOff,
    setAddingDaysOff,
    generating,
    setGenerating,
    calendarAction,
  };
}
