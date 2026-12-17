import {
  addDays,
  isSchoolDate,
  i18n as moduleI18n,
  monday,
  personIdFor,
  timeLabel as time,
  today,
  useAuthUser,
  useConfirm,
  useTranslation as useModuleTranslation,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useReferenceNames,
  useWorkspaceRefresh,
} from "@bod/core";
import { scheduleNames, timetableQueries } from "@bod/timetable";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { classbookQueries } from "../../workspace/queries";
import {
  buildJournalDay,
  chooseJournalPage,
  journalIdentity,
  matchesJournalSelection,
  nextUnfinishedLesson,
} from "../journal";
import { journalScopes } from "../scopes";

export function useLessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  useModuleTranslation("classbook");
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
      title: moduleI18n.t("classbook:copy.discardTheLessonDraft"),
      description: moduleI18n.t("classbook:copy.saveOrDiscardTheRecordBeforeChanging"),
      confirmLabel: moduleI18n.t("classbook:copy.discardChanges"),
      destructive: true,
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
  const [requestedGroup, selectGroup] = useQueryValue("journalGroup");
  const [requestedScope, selectScope] = useQueryValue("journalScope");
  const [lessonFilter, setLessonFilter] = useQueryValue("journalFilter", "all");
  const setGroup = (value: string) => selectGroup(value, { hodina: "" });
  const setScope = (value: string) => selectScope(value, { journalGroup: "", hodina: "" });
  const [extra, setExtra] = useState(false);
  const week = monday(day);
  const entriesQuery = useQuery({
    ...classbookQueries.lessons({ from: week, to: addDays(week, 7) }),
    enabled: can("classbook.manage") || can("classbook.read") || can("attendance.mark"),
  });
  const schedule = useQuery({
    ...timetableQueries.week(week, addDays(week, 7)),
    enabled: can("timetable.read"),
  });
  const entries = entriesQuery.data ?? [];
  const planned = schedule.data ?? [];
  const names = scheduleNames(planned, references);
  const hasOwnLessons =
    entries.some((row) => row.actual_teacher_id === personIdFor(user)) ||
    planned.some((row) => row.teacher_id === personIdFor(user));
  const schoolScope =
    can("classbook.manage") &&
    (requestedScope === "school" || (requestedScope !== "own" && !hasOwnLessons));
  const scopedEntries = schoolScope
    ? entries
    : entries.filter((row) => row.actual_teacher_id === personIdFor(user));
  const scopedPlanned = schoolScope
    ? planned
    : planned.filter((row) => row.teacher_id === personIdFor(user));
  const groups = journalScopes(scopedEntries, scopedPlanned, names.teaching_groups ?? {});
  const fullDay = buildJournalDay(scopedEntries, scopedPlanned, day);
  const explicit = fullDay.pages.find((page) => matchesJournalSelection(page, selected));
  const selectedGroup = explicit?.entry?.group_id ?? explicit?.lesson?.group_id;
  const scopeGroup =
    groups.find((row) => row.id === requestedGroup) ??
    (!requestedGroup && selectedGroup
      ? groups.find((row) => row.groupIds.has(selectedGroup))
      : undefined) ??
    groups.find((row) =>
      fullDay.pages.some((page) =>
        row.groupIds.has(page.entry?.group_id ?? page.lesson?.group_id ?? ""),
      ),
    ) ??
    groups[0];
  const group = schoolScope
    ? (scopeGroup?.id ?? "")
    : groups.some((row) => row.id === requestedGroup)
      ? requestedGroup
      : "";
  const groupIds = groups.find((row) => row.id === group)?.groupIds;
  const groupEntries = groupIds
    ? scopedEntries.filter((row) => groupIds.has(row.group_id))
    : scopedEntries;
  const groupLessons = groupIds
    ? scopedPlanned.filter((row) => groupIds.has(row.group_id))
    : scopedPlanned;
  const { pages, completed } = buildJournalDay(groupEntries, groupLessons, day);
  const unfinishedOnly = lessonFilter === "open";
  const visiblePages = unfinishedOnly
    ? pages.filter((page) => page.entry?.status !== "signed")
    : pages;
  const chosen = chooseJournalPage(visiblePages, selected);
  const next =
    can("classbook.write") || can("classbook.manage")
      ? nextUnfinishedLesson(groupEntries, groupLessons, week, chosen)
      : undefined;
  const loading = entriesQuery.isLoading || schedule.isLoading;
  const failed = entriesQuery.isError || schedule.isError;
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
    next,
    schoolScope,
    setScope,
    hasOwnLessons,
    loading,
    failed,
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
    visiblePages,
    unfinishedOnly,
    setLessonFilter,
    completed,
    chosen,
    time,
  };
}
