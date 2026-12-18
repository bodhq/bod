import type { Row } from "@bod/core";

import {
  i18n as moduleI18n,
  recordQueries,
  rowLabel,
  searchText,
  useConfirm,
  useTranslation as useModuleTranslation,
  useQueryValue,
  useRecordCatalog,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useSchoolSpaces } from "./useSchoolSpaces";

export function useRoomStudio() {
  useModuleTranslation("rooms");
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const { queries, rooms, types, areas, unplaced, floorById } = useSchoolSpaces();
  const [building, setBuilding] = useQueryValue("roomBuilding");
  const [search, writeSearch] = useQueryValue("roomSearch");
  const [type, setType] = useQueryValue("roomType");
  const [capacity, setCapacity] = useQueryValue("minimumCapacity", "0");
  const setSearch = (search: string) => writeSearch(search, {}, { replace: true });
  const clearFilters = () =>
    writeSearch("", { roomType: "", minimumCapacity: "", roomBuilding: "" });
  const [selectedId, setSelectedId] = useQueryValue("record");
  const [requestedSection, setSection] = useQueryValue("section", "availability");
  const section = ["groups", "equipment"].includes(requestedSection)
    ? requestedSection
    : "availability";
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const [typeOpen, setTypeOpen] = useState<{ row?: Row } | null>(null);
  const selectedRow = rooms.find((row) => row.id === selectedId);
  const room = useQuery(
    recordQueries.item(getResource("rooms"), editor?.row ?? selectedRow, !!editor?.row),
  );
  const roomType = useQuery(recordQueries.item(getResource("room_types"), typeOpen?.row, true));
  const selected = selectedRow && room.data?.id === selectedRow.id ? room.data : undefined;
  const roomsLoaded = queries[0]?.isSuccess;
  useEffect(() => {
    if (!selectedId || !roomsLoaded || selectedRow) return;
    setSelectedId("", { section: "" }, { replace: true });
  }, [selectedId, roomsLoaded, selectedRow, setSelectedId]);
  const typeName = (code: unknown) => {
    const row = types.find((row) => row.code === code);
    return row ? rowLabel(row) : String(code ?? moduleI18n.t("rooms:copy.typeNotSpecified"));
  };
  const locations = areas.filter((area) => area.floors.some((floor) => floor.rooms.length));
  if (unplaced.length)
    locations.push({
      id: "unplaced",
      name: moduleI18n.t("rooms:directory.unplaced"),
      code: "",
      floors: [{ id: "unplaced", name: "", width: 0, height: 0, rooms: unplaced }],
    });
  const activeBuilding = locations.some((item) => item.id === building) ? building : "";
  const needle = searchText(search);
  const visible = rooms.filter(
    (row) =>
      (!type || row.room_type_code === type) &&
      Number(row.capacity) >= Number(capacity) &&
      searchText(`${rowLabel(row)} ${row.code}`).includes(needle),
  );
  const groupRooms = (matches: ReadonlySet<unknown>, scope = "") =>
    locations
      .filter((area) => !scope || area.id === scope)
      .map((area) => ({
        ...area,
        floors: area.floors
          .map((floor) => ({
            ...floor,
            matches: floor.rooms
              .filter((room) => matches.has(room.id))
              .sort(
                (a, b) =>
                  Number(a.y ?? Infinity) - Number(b.y ?? Infinity) ||
                  Number(a.x ?? Infinity) - Number(b.x ?? Infinity) ||
                  String(a.code).localeCompare(String(b.code), undefined, { numeric: true }),
              ),
          }))
          .filter((floor) => floor.matches.length),
      }))
      .filter((area) => area.floors.length);
  const directory = groupRooms(new Set(visible.map((row) => row.id)), activeBuilding);
  const locationFor = (row: Row) => {
    const floor = floorById.get(String(row.floor_id));
    if (!floor) return;
    const building = areas.find((item) => item.floors.some((entry) => entry.id === floor.id));
    if (!building) return floor.name;
    return moduleI18n.t("rooms:plan.floorLocation", { building: building.name, floor: floor.name });
  };
  return {
    directory,
    groupRooms,
    locations,
    building: activeBuilding,
    setBuilding,
    locationFor,
    getResource,
    refresh,
    confirm,
    queries,
    room,
    roomType,
    hasSelection: !!selectedRow,
    rooms,
    types,
    search,
    setSearch,
    clearFilters,
    type,
    setType,
    capacity,
    setCapacity,
    setSelectedId,
    section,
    setSection,
    editor,
    setEditor,
    typeOpen,
    setTypeOpen,
    selected,
    typeName,
  };
}
