import type { Row } from "@bod/core";

import {
  i18n as moduleI18n,
  recordQueries,
  request,
  useConfirm,
  useDiscardChanges,
  useTranslation as useModuleTranslation,
  useRecordCatalog,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  bellDayDefaults,
  buildBellDay,
  clockMinutes,
  clockTime,
} from "../../../grid/bell-schedule";

export function useBellSchedule({ grid, readOnly = false }: { grid: Row; readOnly?: boolean }) {
  useModuleTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const resource = getResource("time_slots");
  const refresh = useWorkspaceRefresh(),
    confirm = useConfirm(),
    client = useQueryClient();
  const key = recordQueries.all(resource).queryKey;
  const query = useQuery(recordQueries.all(resource));
  const slots = (query.data ?? [])
    .filter((row) => row.time_grid_id === grid.id)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const [building, setBuilding] = useState(false),
    [started, setStarted] = useState(false);
  const [start, setStart] = useState(bellDayDefaults.start),
    [count, setCount] = useState(bellDayDefaults.count),
    [duration, setDuration] = useState(bellDayDefaults.duration),
    [pause, setPause] = useState(bellDayDefaults.pause),
    [longPause, setLongPause] = useState(bellDayDefaults.longPause),
    [longAfter, setLongAfter] = useState(bellDayDefaults.longAfter);
  const [editor, setEditor] = useState<{ row?: Row; initial: Row } | null>(null);
  // prestavka ma smysl jen mezi dvema hodinami. pri docasnem zkraceni dne zachovej puvodni volbu.
  const breakAfter = longAfter < count ? longAfter : 0;
  const build = () =>
    buildBellDay(
      start,
      count,
      duration,
      count === 1 ? 0 : pause,
      breakAfter ? longPause : 0,
      breakAfter,
    );
  let preview: ReturnType<typeof buildBellDay> = [],
    previewError = "";
  try {
    preview = build();
  } catch (error) {
    previewError = (error as Error).message;
  }
  const create = useMutation({
    mutationFn: async () => {
      if (readOnly)
        throw new Error(moduleI18n.t("timetable:copy.aPublishedBellScheduleCannotBeChanged"));
      const planned = build();
      setStarted(true);
      try {
        for (const row of planned) {
          const existing = slots.find((slot) => Number(slot.position) === row.position);
          if (existing) {
            if (
              String(existing.start_time).slice(0, 5) === row.start_time.slice(0, 5) &&
              String(existing.end_time).slice(0, 5) === row.end_time.slice(0, 5)
            )
              continue;
            throw new Error(moduleI18n.t("timetable:copy.thisBellScheduleAlreadyContainsAPeriod"));
          }
          const saved = await request<Row>("POST", resource.path, {
            body: resource.parseCreate({ ...row, time_grid_id: grid.id }),
          });
          client.setQueryData<Row[]>(key, (previous) => [...(previous ?? []), saved]);
        }
        setBuilding(false);
        setStarted(false);
      } finally {
        await refresh();
      }
    },
  });
  const dirty =
    !started &&
    (start !== bellDayDefaults.start ||
      count !== bellDayDefaults.count ||
      duration !== bellDayDefaults.duration ||
      pause !== bellDayDefaults.pause ||
      longPause !== bellDayDefaults.longPause ||
      longAfter !== bellDayDefaults.longAfter);
  useUnsavedChanges(building && (dirty || create.isPending));
  const closeBuild = useDiscardChanges(dirty, create.isPending, () => {
    if (!started) {
      setStart(bellDayDefaults.start);
      setCount(bellDayDefaults.count);
      setDuration(bellDayDefaults.duration);
      setPause(bellDayDefaults.pause);
      setLongPause(bellDayDefaults.longPause);
      setLongAfter(bellDayDefaults.longAfter);
    }
    setBuilding(false);
  });
  const add = () => {
    const last = slots.at(-1);
    const next = last
      ? Math.min(1380, clockMinutes(String(last.end_time)) + bellDayDefaults.pause)
      : clockMinutes(bellDayDefaults.start);
    setEditor({
      initial: {
        start_time: clockTime(next),
        end_time: clockTime(Math.min(1439, next + bellDayDefaults.duration)),
        position: last ? Number(last.position) + 1 : 1,
      },
    });
  };
  return {
    dirty,
    closeBuild,
    resource,
    refresh,
    confirm,
    key,
    query,
    slots,
    building,
    setBuilding,
    started,
    start,
    setStart,
    count,
    setCount,
    duration,
    setDuration,
    pause,
    setPause,
    longPause,
    setLongPause,
    longAfter: breakAfter,
    setLongAfter,
    editor,
    setEditor,
    preview,
    previewError,
    create,
    add,
  };
}
