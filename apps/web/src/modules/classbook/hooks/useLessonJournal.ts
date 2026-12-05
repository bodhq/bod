"use client";
import type { ClassbookEntriesRead } from "@bod/api-client/types.gen";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { useAuthUser } from "@/core/auth/store";
import { useQueryValue } from "@/core/hooks/useQueryValue";
import { listAllRows, workspaceKey } from "@/core/records/api";
import { useRecordCatalog } from "@/core/records/catalog";
import { usePermissions, useReferenceNames, useWorkspaceRefresh } from "@/core/records/hooks";
import { addDays, isSchoolDate, monday, timeLabel as time, today } from "@/core/time/school";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";
import { scheduleNames } from "@/modules/timetable/names";
import { timetableQueries } from "@/modules/timetable/queries";

import {
  buildJournalDay,
  chooseJournalPage,
  journalIdentity,
  matchesJournalSelection,
} from "../journal";
import { classbookQueries } from "../queries";

export function useLessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const [selected, setSelected] = useQueryValue("hodina");
  const confirm = useConfirm();
  const [drafts, setDrafts] = useState<Record<string, boolean>>({});
  const dirty = Object.values(drafts).some(Boolean);
  const reportDirty = useCallback(
    (key: string, value: boolean) =>
      setDrafts((previous) => (previous[key] === value ? previous : { ...previous, [key]: value })),
    [],
  );
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const navigate = (action: () => void) => {
    if (!dirty) {
      action();
      return;
    }
    confirm({
      title: "Zahodit rozepsaný zápis?",
      description: "Před změnou dne nebo skupiny zápis uložte, nebo změny zahoďte.",
      confirmLabel: "Zahodit změny",
      onConfirm: action,
    });
  };
  const user = useAuthUser();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const { getResource } = useRecordCatalog();
  const references = useReferenceNames(["subjects", "teaching_groups", "rooms", "users"]);
  const [requestedDay, selectDay] = useQueryValue("den");
  const day = isSchoolDate(requestedDay) ? requestedDay : today();
  const setDay = (value: string) => selectDay(value, { hodina: "" });
  const [group, setGroup] = useState("");
  const [extra, setExtra] = useState(false);
  const managed = useQuery({
    queryKey: [...workspaceKey, "journal-entries"],
    queryFn: ({ signal }) =>
      listAllRows(getResource("classbook_entries"), signal) as Promise<ClassbookEntriesRead[]>,
    enabled: can("classbook.manage"),
  });
  const own = useQuery({
    ...classbookQueries.lessons(),
    enabled: !can("classbook.manage") && (can("classbook.read") || can("attendance.mark")),
  });
  const week = monday(day);
  const schedule = useQuery({
    ...timetableQueries.week(week, addDays(week, 7)),
    enabled: can("timetable.read"),
  });
  const entriesQuery = can("classbook.manage") ? managed : own;
  const entries = entriesQuery.data ?? [];
  const planned = schedule.data ?? [];
  const names = scheduleNames(planned, references);
  const groups = [
    ...new Set([
      ...entries.map((entry) => entry.group_id),
      ...planned.map((lesson) => lesson.group_id),
    ]),
  ];
  const { pages, completed } = buildJournalDay(entries, planned, day, group);
  const chosen = chooseJournalPage(pages, selected);
  useEffect(() => {
    if (
      chosen &&
      !matchesJournalSelection(chosen, selected) &&
      entriesQuery.isSuccess &&
      (!can("timetable.read") || schedule.isSuccess)
    ) {
      setSelected(journalIdentity(chosen), {}, { replace: true });
    }
  }, [selected, chosen, entriesQuery.isSuccess, schedule.isSuccess, can, setSelected]);
  return {
    setSelected,
    reportDirty,
    navigate,
    user,
    can,
    refresh,
    getResource,
    names,
    day,
    setDay,
    group,
    setGroup,
    extra,
    setExtra,
    schedule,
    entriesQuery,
    groups,
    pages,
    completed,
    chosen,
    time,
  };
}
