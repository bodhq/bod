import type {
  BuildingFloorsRead,
  BuildingLayoutRead,
  BuildingsRead,
  RoomsRead,
} from "@bod/api-client/types.gen";
import type { SchoolPlan } from "./school-plan";

import {
  apiClient,
  apiVoid,
  collectPages,
  PAGE_SIZE as limit,
  i18n as moduleI18n,
  request,
} from "@bod/core";

import { planLocations, suggestBuildingCode } from "./school-plan";

export const getBuildingLayouts = (signal?: AbortSignal) =>
  collectPages(
    async (offset) =>
      request<BuildingsRead[]>("GET", "/api/v1/rooms/buildings", {
        signal,
        query: { offset, limit },
      }),
    signal,
  ).then((buildings) =>
    Promise.all(
      buildings.map((building) =>
        request<BuildingLayoutRead>(
          "GET",
          `/api/v1/rooms/buildings/${encodeURIComponent(building.id)}/layout`,
          { signal },
        ),
      ),
    ),
  );

export async function saveSchoolLayout(
  plan: SchoolPlan,
  layouts: BuildingLayoutRead[],
  rooms: RoomsRead[],
  ensureCurrent: () => void = () => {},
): Promise<SchoolPlan> {
  ensureCurrent();
  const buildingIds = new Map<string, string>();
  const floorIds = new Map<string, string>();
  const currentBuildings = layouts;
  const currentFloors = layouts.flatMap((building) => building.floors);
  const usedCodes = new Set(layouts.map((building) => building.code.toLocaleUpperCase("cs")));
  const buildingCodes = new Map<string, string>();

  for (const building of plan.buildings) {
    const code = building.code.trim() || suggestBuildingCode(building.name, [...usedCodes]);

    const existing =
      currentBuildings.find((item) => item.id === building.id) ??
      currentBuildings.find(
        (item) => item.code.toLocaleUpperCase("cs") === code.toLocaleUpperCase("cs"),
      );
    const saved = existing
      ? existing.name === building.name && existing.code === code
        ? existing
        : await request<BuildingsRead>("PATCH", `/api/v1/rooms/buildings/${existing.id}`, {
            body: { name: building.name, code },
          }).then((updated) => ({ ...existing, ...updated }))
      : await request<BuildingsRead>("POST", "/api/v1/rooms/buildings", {
          body: { name: building.name, code, address: null },
        }).then((created) => ({ ...created, floors: [] }));
    buildingIds.set(building.id, saved.id);
    buildingCodes.set(building.id, saved.code);
    usedCodes.add(saved.code.toLocaleUpperCase("cs"));
    ensureCurrent();
  }

  const desiredFloors = new Set<string>();
  for (const building of plan.buildings) {
    const buildingId = buildingIds.get(building.id);
    if (!buildingId) throw new Error(moduleI18n.t("rooms:copy.someBuildingsCouldNotBeSaved"));
    for (const [index, floor] of building.floors.entries()) {
      const number = floor.number ?? index;
      const existing =
        currentFloors.find((item) => item.id === floor.id) ??
        currentFloors.find((item) => item.building_id === buildingId && item.number === number);
      const saved = existing
        ? existing.building_id === buildingId &&
          existing.number === number &&
          existing.name === floor.name
          ? existing
          : await request<BuildingFloorsRead>(
              "PATCH",
              `/api/v1/rooms/building-floors/${existing.id}`,
              { body: { building_id: buildingId, number, name: floor.name } },
            )
        : await request<BuildingFloorsRead>("POST", "/api/v1/rooms/building-floors", {
            body: { building_id: buildingId, number, name: floor.name },
          });
      floorIds.set(floor.id, saved.id);
      desiredFloors.add(saved.id);
      ensureCurrent();
    }
  }

  const locations = planLocations(plan);
  const desiredRoomFloors = new Map<string, string>();
  for (const [roomId, location] of locations) {
    const floorId = floorIds.get(location.floor.id);
    if (!floorId) throw new Error(moduleI18n.t("rooms:copy.someFloorsCouldNotBeSaved"));
    desiredRoomFloors.set(roomId, floorId);
  }
  const knownRoomIds = new Set(rooms.map((room) => room.id));
  for (const roomId of desiredRoomFloors.keys())
    if (!knownRoomIds.has(roomId))
      throw new Error(moduleI18n.t("rooms:copy.thePlanContainsARoomThatIs"));

  for (const room of rooms) {
    const floorId = desiredRoomFloors.get(room.id) ?? null;
    if (room.floor_id === floorId) continue;
    await request<RoomsRead>("PATCH", `/api/v1/rooms/${room.id}`, {
      body: {
        floor_id: floorId,
        x: null,
        y: null,
        width: null,
        height: null,
      },
    });
    ensureCurrent();
  }

  for (const floor of currentFloors)
    if (!desiredFloors.has(floor.id)) {
      ensureCurrent();
      apiVoid(await apiClient.delete({ url: `/api/v1/rooms/building-floors/${floor.id}` }));
      ensureCurrent();
    }
  const desiredBuildings = new Set(buildingIds.values());
  for (const building of layouts)
    if (!desiredBuildings.has(building.id)) {
      ensureCurrent();
      apiVoid(await apiClient.delete({ url: `/api/v1/rooms/buildings/${building.id}` }));
      ensureCurrent();
    }

  const remappedIds = new Map([...buildingIds, ...floorIds]);
  return {
    ...plan,
    buildings: plan.buildings.map((building) => ({
      ...building,
      id: buildingIds.get(building.id) ?? building.id,
      code: buildingCodes.get(building.id) ?? building.code,
      floors: building.floors.map((floor) => ({
        ...floor,
        id: floorIds.get(floor.id) ?? floor.id,
      })),
    })),
    links: plan.links.map((link) => ({
      ...link,
      from: remappedIds.get(link.from) ?? link.from,
      to: remappedIds.get(link.to) ?? link.to,
    })),
  };
}
