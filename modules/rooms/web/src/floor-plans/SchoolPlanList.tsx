import type { RoomsRead } from "@bod/api-client/types.gen";
import type { SchoolAreaTarget } from "./SchoolAreaDialog";
import type { SchoolPlan } from "./school-plan";

import {
  Button,
  Checkbox,
  DetailSection,
  DisclosureSummary,
  Panel,
  PanelHeader,
  RecordRow,
  RowActions,
  searchText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { displayCost } from "../transfers/connections";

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
  const [linksOpen, setLinksOpen] = useState(false);
  return (
    <div className="ui-stack">
      {plan.buildings.map((building) => (
        <Panel key={building.id} className="ui-stack">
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
          {building.floors.map((floor) => (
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
                    actions={[
                      {
                        label: t("plan.removeFloor"),
                        tone: "danger",
                        disabled,
                        onClick: () => onRemove(building.id, floor.id),
                      },
                    ]}
                  />
                </div>
              }
            >
              <ValueGroup>
                <ValueText>{t("types.count", { count: floor.roomIds.length })}</ValueText>
                <ValueText>{t("plan.sameFloor", { cost: displayCost(floor.cost) })}</ValueText>
              </ValueGroup>
              <div className="school-room-list">
                {rooms
                  .filter(
                    (room) =>
                      floor.roomIds.includes(room.id) &&
                      searchText(`${room.code} ${room.name ?? ""}`).includes(searchText(search)),
                  )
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
        </Panel>
      ))}
      {plan.buildings.length > 1 && (
        <details onToggle={(event) => setLinksOpen(event.currentTarget.open)}>
          <DisclosureSummary>{t("plan.buildingLinks")}</DisclosureSummary>
          {linksOpen && (
            <ul className="ui-plain-list">
              {plan.buildings.flatMap((from, index) =>
                plan.buildings.slice(index + 1).map((to) => {
                  const link = plan.links.find(
                    (item) =>
                      [item.from, item.to].sort().join("/") === [from.id, to.id].sort().join("/"),
                  );
                  return (
                    <RecordRow
                      key={JSON.stringify([from.id, to.id])}
                      title={t("plan.buildingPair", { from: from.name, to: to.name })}
                      metadata={
                        <ValueText>
                          {t("plan.cost", {
                            cost: displayCost(link?.cost ?? plan.betweenBuildings),
                          })}
                        </ValueText>
                      }
                      actions={
                        <Button
                          variant="secondary"
                          disabled={disabled}
                          onClick={() => onEdit({ kind: "link", from: from.id, to: to.id })}
                        >
                          {t("plan.editLink")}
                        </Button>
                      }
                    />
                  );
                }),
              )}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}
