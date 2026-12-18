import type { Row } from "@bod/core";

import {
  i18n as moduleI18n,
  recordQueries,
  rowLabel,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";
import { useQueries } from "@tanstack/react-query";

export function useSchoolSpaces() {
  useTranslation("rooms");
  const { getResource } = useRecordCatalog();
  const queries = useQueries({
    queries: ["rooms", "room_types", "buildings", "building_floors"].map((id) =>
      recordQueries.all(getResource(id)),
    ),
  });
  const rooms = queries[0]?.data ?? [],
    types = queries[1]?.data ?? [];
  const buildings = [...(queries[2]?.data ?? [])].sort((a, b) =>
    String(a.code).localeCompare(String(b.code), undefined, { numeric: true }),
  );
  const floors = [...(queries[3]?.data ?? [])].sort((a, b) => Number(a.number) - Number(b.number));

  const campus = buildings.map((building) => ({
    row: building,
    id: String(building.id),
    name: rowLabel(building),
    code: String(building.code),
    floors: floors
      .filter((floor) => floor.building_id === building.id)
      .map((floor) => ({
        row: floor,
        id: String(floor.id),
        name: floor.name
          ? String(floor.name)
          : floor.number == null
            ? moduleI18n.t("rooms:level.missing")
            : moduleI18n.t("rooms:directory.floor", { number: String(floor.number) }),
        width: Number(floor.width),
        height: Number(floor.height),
        rooms: [] as Row[],
      })),
  }));
  const floorById = new Map(
    campus.flatMap((area) => area.floors.map((floor) => [floor.id, floor] as const)),
  );

  const unplaced: Row[] = [];
  for (const room of rooms) (floorById.get(String(room.floor_id))?.rooms ?? unplaced).push(room);

  const areas: {
    id: string;
    code: string;
    name: string;
    floors: Omit<(typeof campus)[number]["floors"][number], "row">[];
  }[] = campus;
  return { queries, rooms, types, campus, areas, unplaced, floorById };
}
