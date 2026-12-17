import type { RoomsRead } from "@bod/api-client/types.gen";
import type { SchoolPlan } from "../school-plan";
import type { SchoolAreaTarget } from "./SchoolAreaDialog";

import {
  Button,
  Checkbox,
  DetailSection,
  PanelHeader,
  RowActions,
  searchText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { displayCost } from "../../transfers/connections";

export function SchoolPlanList({
  plan,
  rooms,
  selected,
  search,
  disabled,
  onSelect,
  onMove,
  onEdit,
  onRemove,
}: {
  plan: SchoolPlan;
  rooms: RoomsRead[];
  selected: string[];
  search: string;
  disabled: boolean;
  onSelect: (id: string) => void;
  onMove: (floorId: string | null) => void;
  onEdit: (target: SchoolAreaTarget) => void;
  onRemove: (buildingId: string, floorId?: string) => void;
}) {
  const { t } = useTranslation("rooms");

  const needle = searchText(search);
  const matches = new Map(
    rooms
      .filter((room) => !needle || searchText(`${room.code} ${room.name ?? ""}`).includes(needle))
      .map((row) => [row.id, row]),
  );
  const buildings =
    needle && !selected.length
      ? plan.buildings.flatMap((building) => {
          const floors = building.floors.filter((floor) =>
            floor.roomIds.some((id) => matches.has(id)),
          );
          return floors.length ? [building] : [];
        })
      : plan.buildings;
  return (
    <div className="ui-stack">
      {!!needle && !matches.size && <p role="status">{t("overview.noMatch")}</p>}
      {buildings.map((building) => (
        <section key={building.id} className="ui-stack">
          <PanelHeader
            title={building.name}
            level="h3"
            actions={
              <RowActions
                label={building.name}
                primary={{
                  label: t("plan.addFloor"),
                  disabled: disabled || building.floors.length >= 25,
                  onClick: () => onEdit({ kind: "floor", buildingId: building.id }),
                }}
                actions={[
                  {
                    label: t("plan.editBuilding"),
                    disabled,
                    onClick: () => onEdit({ kind: "building", id: building.id }),
                  },
                  {
                    label: t("plan.removeBuilding"),
                    tone: "danger",
                    disabled,
                    onClick: () => onRemove(building.id),
                  },
                ]}
              />
            }
          />
          <ValueGroup>
            <ValueText>{building.code}</ValueText>
            <ValueText>
              {t("plan.betweenFloors", { cost: displayCost(building.betweenFloors) })}
            </ValueText>
          </ValueGroup>
          {building.floors
            .filter(
              (floor) =>
                !needle || selected.length > 0 || floor.roomIds.some((id) => matches.has(id)),
            )
            .map((floor) => (
              <DetailSection
                key={floor.id}
                title={floor.name}
                actions={
                  <div className="page-actions">
                    {selected.length > 0 && (
                      <Button disabled={disabled} onClick={() => onMove(floor.id)}>
                        {t("plan.placeHere", { count: selected.length })}
                      </Button>
                    )}
                    <RowActions
                      label={floor.name}
                      primary={{
                        label: t("plan.floorRule"),
                        disabled,
                        onClick: () =>
                          onEdit({ kind: "floor", buildingId: building.id, id: floor.id }),
                      }}
                      actions={
                        building.floors.length > 1
                          ? [
                              {
                                label: t("plan.removeFloor"),
                                tone: "danger",
                                disabled,
                                onClick: () => onRemove(building.id, floor.id),
                              },
                            ]
                          : []
                      }
                    />
                  </div>
                }
              >
                <ValueGroup>
                  <ValueText>{t("types.count", { count: floor.roomIds.length })}</ValueText>
                  <ValueText>{t("plan.sameFloor", { cost: displayCost(floor.cost) })}</ValueText>
                </ValueGroup>
                <div className="school-room-list">
                  {floor.roomIds
                    .flatMap((id) => matches.get(id) ?? [])
                    .map((room) => (
                      <Checkbox
                        key={room.id}
                        checked={selected.includes(room.id)}
                        disabled={disabled}
                        onChange={() => onSelect(room.id)}
                        label={
                          room.name && room.name !== room.code
                            ? t("plan.roomName", { code: room.code, name: room.name })
                            : room.code
                        }
                      />
                    ))}
                </div>
                {!floor.roomIds.length && <p>{t("plan.emptyFloor")}</p>}
              </DetailSection>
            ))}
        </section>
      ))}
    </div>
  );
}
