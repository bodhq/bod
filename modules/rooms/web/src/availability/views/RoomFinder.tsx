import type { useRoomStudio } from "../../inventory/hooks/useRoomStudio";

import {
  Button,
  Checkbox,
  ChoicePicker,
  Dialog,
  DialogActions,
  dateLabel,
  EmptyState,
  ErrorState,
  FormActions,
  FormGrid,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  rowLabel,
  Select,
  Stack,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { type ReactNode, useId, useState } from "react";

import { useEquipmentTypes } from "../../equipment/api";
import { BuildingSelector } from "../../inventory/components/BuildingSelector";
import { RoomList } from "../../inventory/components/RoomList";
import { roomLimits } from "../../workspace/limits";
import { type RoomSearch, useRoomAvailability } from "../api";
import {
  currentPeriod,
  type Period,
  RoomPeriod,
  roomInterval,
  useRoomBooking,
} from "../components/RoomPeriod";

export function RoomFinder({
  model,
  initial,
  renderDetail,
  onClose,
}: {
  model: ReturnType<typeof useRoomStudio>;
  renderDetail: (period?: Period) => ReactNode;
  initial: { q: string; type: string; capacity: string };
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const { types, locations, building, setBuilding } = model;
  const formId = useId();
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

  const query = useRoomAvailability(scope, !!building);
  const results = new Map(query.data?.map((item) => [item.id, item]));
  const shown = model.groupRooms(new Set(results.keys()), building);
  const [error, setError] = useState<unknown>(null);
  const set = (next: typeof v) => {
    setFilters(next);
    setError(null);
  };
  const finder = (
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
        <Dialog
          open
          showCancel
          size="wide"
          onClose={onClose}
          cancelLabel={t("detail.back")}
          contentKey={scope ? "results" : "criteria"}
          title={t(scope ? "finder.results" : "finder.title")}
          description={
            scope
              ? t("finder.period", {
                  from: dateLabel(scope.starts_at, true),
                  to: dateLabel(scope.ends_at, true),
                })
              : t("finder.hint")
          }
        >
          <Stack>
            {scope && (
              <DialogActions>
                <div className="page-actions">
                  <Button variant="secondary" onClick={() => setScope(null)}>
                    {t("finder.adjust")}
                  </Button>
                </div>
              </DialogActions>
            )}
            {locations.length > 1 && (
              <BuildingSelector
                locations={locations}
                building={building}
                setBuilding={setBuilding}
              />
            )}
            {!scope && (
              <form
                id={formId}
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

                    setError(null);
                  } catch (reason) {
                    setError(reason);
                  }
                }}
              >
                <FormGrid>
                  <RoomPeriod value={v} onChange={(period) => set({ ...v, ...period })} />
                  <Input
                    label={t("finder.search")}
                    value={v.q}
                    type="search"
                    maxLength={roomLimits.searchLength}
                    onChange={(event) => set({ ...v, q: event.target.value })}
                  />
                  <Input
                    label={t("finder.capacity")}
                    type="number"
                    min={roomLimits.capacity.minValue ?? undefined}
                    max={roomLimits.capacity.maxValue ?? undefined}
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
                </FormGrid>
                {equipment.isError ? (
                  <ErrorState error={equipment.error} onRetry={equipment.refetch} />
                ) : equipment.isPending ? (
                  <LoadingState layout="inline" />
                ) : equipment.data.some((type) => type.is_active) || v.equipment.length ? (
                  <ChoicePicker
                    label={t("equipment.title")}
                    value={v.equipment}
                    multiple
                    limit={roomLimits.searchTypes}
                    onChange={(ids) => set({ ...v, equipment: ids })}
                    options={equipment.data
                      .filter((type) => type.is_active)
                      .map((type) => ({ value: type.code, label: type.name }))}
                  />
                ) : null}
                {v.equipment.length > 0 && (
                  <Input
                    label={t("finder.equipmentQuantity")}
                    type="number"
                    min={roomLimits.searchQuantity.minValue ?? undefined}
                    max={roomLimits.searchQuantity.maxValue ?? undefined}
                    step={1}
                    required
                    value={v.quantity}
                    onChange={(event) => set({ ...v, quantity: event.target.value })}
                  />
                )}
                <Checkbox
                  label={t("finder.onlyAvailable")}
                  checked={v.available}
                  onChange={(event) => set({ ...v, available: event.target.checked })}
                />
                {error != null && <ErrorState error={error} />}
                <FormActions
                  form={formId}
                  pending={query.isFetching}
                  submitLabel={t("finder.find")}
                  onCancel={onClose}
                />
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
                {!building && <LoadMore {...query.continuation} />}
              </>
            )}

            {scope && !!shown.length && !query.isError && (
              <RoomList model={{ ...model, directory: shown, results, reserve }} />
            )}
          </Stack>
        </Dialog>
      )}
    </Booking>
  );
  return (
    <>
      {finder}
      {renderDetail(scope ? { starts: v.starts, ends: v.ends } : undefined)}
    </>
  );
}
