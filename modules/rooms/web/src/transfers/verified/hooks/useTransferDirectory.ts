import { searchText, useQueryValue, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useSchoolSpaces } from "../../../inventory/hooks/useSchoolSpaces";
import { transferTimeApi, transferTimeKey } from "../api";

export type RoomStop = { id: string; code: string; label: string; area: string; floor: string };

export function useTravelDuration() {
  const { t } = useTranslation("rooms");
  return (seconds: number) =>
    t(
      seconds < 60 ? "routes.seconds" : seconds % 60 ? "verified.durationValue" : "routes.minutes",
      { minutes: Math.floor(seconds / 60), seconds: seconds % 60 },
    );
}

export function useTransferDirectory() {
  const { t, i18n } = useTranslation("rooms");
  const { queries, rooms, areas } = useSchoolSpaces();
  const floors = new Map(
    areas.flatMap((b) => b.floors.map((f) => [f.id, [b.name, f.name].join(", ")] as const)),
  );
  const directory: RoomStop[] = rooms.map((row) => {
    const code = String(row.code);
    const name = String(row.name ?? "");
    const floor = String(row.floor_id ?? "");
    return {
      id: String(row.id),
      code,
      label: name && name !== code ? [code, name].join(", ") : code,
      floor,
      area: floors.get(floor) ?? t("directory.unplaced"),
    };
  });
  const order = new Intl.Collator(i18n.resolvedLanguage, { numeric: true });
  directory.sort((a, b) => order.compare(a.code, b.code));
  const [originId, choose] = useQueryValue("origin");
  const [destination, setDestination] = useQueryValue("destination");
  const origin = directory.find((room) => room.id === originId) ?? directory[0];
  const [search, filter] = useState("");
  const [mode, setMode] = useState("all");
  const [batchFrom, setBatchFrom] = useState("");
  const batch = !!origin && origin.id === batchFrom && !destination;
  const [selection, select] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const times = useQuery({
    queryKey: [...transferTimeKey, origin?.id],
    queryFn: ({ signal }) => transferTimeApi.list(origin?.id ?? "", signal),
    enabled: !!origin,
  });
  const targets = directory.filter((room) => room.id !== origin?.id);
  const index = new Map((times.data ?? []).map((row) => [row.to_room_id, row]));
  const selected = targets.filter((room) => selection.includes(room.id));
  const saved = targets.filter((room) => index.get(room.id)?.known).length;
  const needle = searchText(search.trim());
  const groups = new Map<string, RoomStop[]>();
  for (const room of targets) {
    const known = index.get(room.id)?.known;
    if (needle && !searchText(`${room.label} ${room.area}`).includes(needle)) continue;
    if (
      batch
        ? known && !selection.includes(room.id)
        : mode === "missing"
          ? known
          : mode === "known" && !known
    )
      continue;
    const list = groups.get(room.floor) ?? [];
    list.push(room);
    groups.set(room.floor, list);
  }
  const reset = () => {
    select([]);
    setBatchFrom("");
    setEditing(false);
  };
  const current =
    originId && origin?.id !== originId
      ? undefined
      : targets.find((room) => room.id === destination);
  return {
    directory,
    origin,
    search,
    filter,
    mode,
    setMode,
    batch,
    selection,
    selected,
    index,
    saved,
    total: targets.length,
    pending: queries.some((query) => query.isPending),
    times,
    failure: queries.find((q) => q.error),
    groups: [...groups.values()].sort((a, b) => order.compare(a[0]?.area ?? "", b[0]?.area ?? "")),
    visible: [...groups.values()]
      .flat()
      .sort(
        (a, b) =>
          Number(!!index.get(a.id)?.known) - Number(!!index.get(b.id)?.known) ||
          order.compare(a.code, b.code),
      ),
    editTargets: current ? [current] : editing && batch ? selected : [],
    edit: (id: string) => setDestination(id, { origin: origin?.id ?? "" }),
    close: () => {
      setEditing(false);
      if (destination) setDestination("", {}, { replace: true });
    },
    finish: () => {
      reset();
      if (destination) setDestination("", {}, { replace: true });
    },
    swap: (to: string) => {
      if (origin) choose(to, { destination: origin.id }, { replace: true });
    },
    setOrigin: (id: string) => {
      reset();
      filter("");
      choose(id, { destination: "" });
    },
    start: () => {
      filter("");
      select([]);
      setBatchFrom(origin?.id ?? "");
    },
    apply: () => setEditing(true),
    reset,
    toggle: (ids: string[], add: boolean) =>
      select((old) =>
        add ? [...new Set([...old, ...ids])] : old.filter((id) => !ids.includes(id)),
      ),
  };
}
