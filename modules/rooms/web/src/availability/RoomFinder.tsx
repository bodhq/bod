import type { Row } from "@bod/core";

import {
  Button,
  Checkbox,
  ChoicePicker,
  DateTimePicker,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  Select,
  schoolInstant,
  today,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useEquipmentTypes } from "../equipment/api";
import { type RoomSearch, useRoomAvailability } from "./api";
import { roomReason } from "./messages";
export function RoomFinder({
  types,
  onClose,
  onRoom,
}: {
  types: Row[];
  onClose: () => void;
  onRoom: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const equipment = useEquipmentTypes();
  const [v, set] = useState({
    starts: `${today()}T08:00`,
    ends: `${today()}T09:00`,
    capacity: "1",
    type: "",
    equipment: [] as string[],
    quantity: "1",
    q: "",
    available: false,
  });
  const [scope, setScope] = useState<RoomSearch | null>(null);
  const [offset, setOffset] = useState(0);
  const query = useRoomAvailability(scope, offset);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <Panel>
        <PanelHeader
          title={t("finder.title")}
          description={t("finder.hint")}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {t("detail.back")}
            </Button>
          }
        />
        <form
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              const starts = schoolInstant(v.starts),
                ends = schoolInstant(v.ends);
              if (starts >= ends || Date.parse(ends) - Date.parse(starts) > 31 * 86400000)
                throw new Error(t("finder.invalidPeriod"));
              setScope({
                starts_at: starts,
                ends_at: ends,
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
          <div className="ui-form-grid">
            <DateTimePicker
              label={t("finder.starts")}
              value={v.starts}
              required
              onChange={(starts) => set({ ...v, starts })}
            />
            <DateTimePicker
              label={t("finder.ends")}
              value={v.ends}
              required
              onChange={(ends) => set({ ...v, ends })}
            />
          </div>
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
      </Panel>
      {scope && (
        <Panel>
          <PanelHeader title={t("finder.results")} description={t("finder.resultsHint")} />
          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={query.refetch} />
          ) : !query.data.length ? (
            <EmptyState title={t("finder.empty")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.map((room) => (
                <RecordRow
                  key={room.id}
                  title={
                    room.name
                      ? t("finder.roomTitle", { code: room.code, name: room.name })
                      : room.code
                  }
                  actions={
                    <Button variant="secondary" onClick={() => onRoom(room.id)}>
                      {t("room.open")}
                    </Button>
                  }
                >
                  <ValueGroup>
                    <ValueText
                      tone={
                        room.status === "available"
                          ? "success"
                          : room.status === "occupied"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {t(`finder.${room.status}`)}
                    </ValueText>
                    <ValueText>{room.room_type_name}</ValueText>
                    <ValueText>{t("room.capacity", { count: room.capacity })}</ValueText>
                  </ValueGroup>
                  {room.reasons.length > 0 && (
                    <ul>
                      {room.reasons.map((reason) => (
                        <li key={reason}>{t(roomReason(reason))}</li>
                      ))}
                    </ul>
                  )}
                  {room.equipment.length > 0 && (
                    <p>
                      {room.equipment
                        .map((item) =>
                          t("finder.equipmentValue", { name: item.name, count: item.quantity }),
                        )
                        .join(", ")}
                    </p>
                  )}
                </RecordRow>
              ))}
            </ul>
          )}
          <Pagination
            offset={offset}
            pageSize={20}
            count={query.data?.length ?? 0}
            pending={query.isFetching}
            onChange={setOffset}
          />
        </Panel>
      )}
    </>
  );
}
