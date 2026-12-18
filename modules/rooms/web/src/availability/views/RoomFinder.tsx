import type { useRoomStudio } from "../../inventory/hooks/useRoomStudio";

import {
  Button,
  Checkbox,
  ChoicePicker,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  rowLabel,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useEquipmentTypes } from "../../equipment/api";
import { BuildingSelector } from "../../inventory/components/BuildingSelector";
import { RoomList } from "../../inventory/components/RoomList";
import { type RoomSearch, useRoomAvailability } from "../api";
import { currentPeriod, RoomPeriod, roomInterval, useRoomBooking } from "../components/RoomPeriod";

export function RoomFinder({
  model,
  initial,
  onClose,
}: {
  model: ReturnType<typeof useRoomStudio>;
  initial: { q: string; type: string; capacity: string };
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const { types, locations, building, setBuilding } = model;
  const equipment = useEquipmentTypes();
  const Booking = useRoomBooking();
  const [v, setFilters] = useState(() => ({
    ...currentPeriod(),
    ...initial,
    equipment: [] as string[],
    quantity: "1",
    available: true,
  }));
  const [scope, setScope] = useState<RoomSearch | null>(null);
  const roomType = types.find((type) => type.code === v.type);
  const [offset, setOffset] = useState(0);
  const query = useRoomAvailability(scope, offset, !!building);
  const results = new Map(query.data?.map((item) => [item.id, item]));
  const shown = model.groupRooms(new Set(results.keys()), building);
  const [error, setError] = useState<unknown>(null);
  const set = (next: typeof v) => {
    setFilters(next);
    setError(null);
  };
  return (
    <Booking
      available={
        !query.isError &&
        !query.isFetching &&
        shown.some((area) =>
          area.floors.some((floor) =>
            floor.matches.some((room) => results.get(String(room.id))?.status === "available"),
          ),
        )
      }
      interval={scope}
      onSaved={() => void query.refetch()}
    >
      {(reserve) => (
        <div className="ui-stack">
          <Panel className="ui-stack">
            <PanelHeader
              title={t(scope ? "finder.results" : "finder.title")}
              description={
                scope
                  ? t("finder.period", {
                      from: dateLabel(scope.starts_at, true),
                      to: dateLabel(scope.ends_at, true),
                    })
                  : t("finder.hint")
              }
              actions={
                <>
                  {scope && (
                    <Button variant="secondary" onClick={() => setScope(null)}>
                      {t("finder.adjust")}
                    </Button>
                  )}
                  <NavigationButton size="default" onClick={onClose}>
                    {t("detail.back")}
                  </NavigationButton>
                </>
              }
            />
            {locations.length > 1 && (
              <BuildingSelector
                locations={locations}
                building={building}
                setBuilding={(value) => {
                  setBuilding(value);
                  setOffset(0);
                }}
              />
            )}
            {!scope && (
              <form
                className="ui-stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  try {
                    const interval = roomInterval(v);
                    if (!interval) throw new Error(t("finder.invalidPeriod"));
                    setScope({
                      ...interval,
                      minimum_capacity: Number(v.capacity),
                      room_type_code: v.type || null,
                      equipment_code: v.equipment,
                      minimum_equipment_quantity: v.equipment.length ? Number(v.quantity) : 1,
                      q: v.q,
                      available_only: v.available,
                    });
                    setOffset(0);
                    setError(null);
                  } catch (reason) {
                    setError(reason);
                  }
                }}
              >
                <div className="room-finder-criteria">
                  <div className="ui-stack">
                    <RoomPeriod value={v} onChange={(period) => set({ ...v, ...period })} />
                  </div>
                  <div className="ui-stack">
                    <div className="ui-form-grid">
                      <Input
                        label={t("finder.search")}
                        value={v.q}
                        type="search"
                        maxLength={100}
                        onChange={(event) => set({ ...v, q: event.target.value })}
                      />
                      <Input
                        label={t("finder.capacity")}
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        required
                        value={v.capacity}
                        onChange={(event) => set({ ...v, capacity: event.target.value })}
                      />
                      <Select
                        label={t("finder.type")}
                        value={v.type}
                        onValueChange={(type) => set({ ...v, type })}
                      >
                        <option value="">{t("finder.anyType")}</option>
                        {types.map((type) => (
                          <option key={String(type.code)} value={String(type.code)}>
                            {rowLabel(type)}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {equipment.isError ? (
                      <ErrorState error={equipment.error} onRetry={equipment.refetch} />
                    ) : equipment.isPending ? (
                      <LoadingState layout="inline" />
                    ) : (
                      <ChoicePicker
                        label={t("equipment.title")}
                        value={v.equipment}
                        multiple
                        onChange={(ids) => set({ ...v, equipment: ids })}
                        options={equipment.data
                          .filter((type) => type.is_active)
                          .map((type) => ({ value: type.code, label: type.name }))}
                      />
                    )}
                    {v.equipment.length > 0 && (
                      <Input
                        label={t("finder.equipmentQuantity")}
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        required
                        value={v.quantity}
                        onChange={(event) => set({ ...v, quantity: event.target.value })}
                      />
                    )}
                  </div>
                </div>
                <Checkbox
                  label={t("finder.onlyAvailable")}
                  checked={v.available}
                  onChange={(event) => set({ ...v, available: event.target.checked })}
                />
                {error != null && <ErrorState error={error} />}
                <div className="page-actions">
                  <Button type="submit" isLoading={query.isFetching}>
                    {t("finder.find")}
                  </Button>
                </div>
              </form>
            )}
            {scope && (
              <>
                <ValueGroup>
                  {v.q && <ValueText>{v.q}</ValueText>}
                  {roomType && <ValueText>{rowLabel(roomType)}</ValueText>}
                  {Number(v.capacity) > 1 && (
                    <ValueText>
                      {t("finder.capacity")}: {v.capacity}
                    </ValueText>
                  )}
                  {equipment.data
                    ?.filter((item) => v.equipment.includes(item.code))
                    .map((item) => (
                      <ValueText key={item.code}>
                        {t("finder.equipmentValue", { name: item.name, count: Number(v.quantity) })}
                      </ValueText>
                    ))}
                  {v.available && <ValueText>{t("finder.onlyAvailable")}</ValueText>}
                </ValueGroup>
                {query.isPending ? (
                  <LoadingState />
                ) : query.isError ? (
                  <ErrorState error={query.error} onRetry={query.refetch} />
                ) : !shown.length ? (
                  <EmptyState
                    title={t("finder.empty")}
                    action={
                      <NavigationButton
                        size="default"
                        onClick={() => {
                          set({
                            ...v,
                            q: "",
                            type: "",
                            equipment: [],
                            quantity: "1",
                            capacity: "1",
                          });
                          setBuilding("");
                          setScope(null);
                        }}
                      >
                        {t("finder.clear")}
                      </NavigationButton>
                    }
                  />
                ) : null}
                {!building && (
                  <Pagination
                    offset={offset}
                    pageSize={20}
                    count={query.data?.length ?? 0}
                    pending={query.isFetching}
                    onChange={setOffset}
                  />
                )}
              </>
            )}
          </Panel>
          {scope && !!shown.length && !query.isError && (
            <RoomList model={{ ...model, directory: shown, results, reserve }} />
          )}
        </div>
      )}
    </Booking>
  );
}
