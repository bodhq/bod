import type { RoomsRead } from "@bod/api-client/types.gen";
import type { SchoolPlan } from "../school-plan";
import type { SchoolAreaTarget } from "./SchoolAreaDialog";

import { ActionDropdown, MenuAction, NavigationButton, useTranslation } from "@bod/core";
import {
  ArrowDownToLine,
  Ellipsis,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { displayCost } from "../../transfers/connections";
import { buildingWidth, usePlanViewport } from "../hooks/usePlanViewport";
import { SchoolRoomChip } from "./SchoolRoomChip";

function AreaMenu({
  name,
  disabled,
  edit,
  remove,
  editLabel,
  removeLabel,
  addFloor,
}: {
  name: string;
  disabled: boolean;
  edit: () => void;
  remove?: () => void;
  editLabel: string;
  removeLabel: string;
  addFloor?: () => void;
}) {
  const { t } = useTranslation("rooms");
  const label = t("plan.manage", { name });
  return (
    <ActionDropdown
      align="end"
      label={label}
      trigger={(props) => (
        <NavigationButton {...props} aria-label={label} disabled={disabled}>
          <Ellipsis aria-hidden="true" />
        </NavigationButton>
      )}
    >
      {(close) => (
        <>
          <MenuAction
            aria-label={editLabel}
            onClick={() => {
              close();
              edit();
            }}
          >
            <Pencil aria-hidden="true" />
            {editLabel}
          </MenuAction>
          {addFloor && (
            <MenuAction
              aria-label={t("plan.addFloor")}
              onClick={() => {
                close();
                addFloor();
              }}
            >
              <Plus aria-hidden="true" />
              {t("plan.addFloor")}
            </MenuAction>
          )}
          {remove && (
            <MenuAction
              aria-label={removeLabel}
              tone="danger"
              onClick={() => {
                close();
                remove();
              }}
            >
              <Trash2 aria-hidden="true" />
              {removeLabel}
            </MenuAction>
          )}
        </>
      )}
    </ActionDropdown>
  );
}

export function SchoolCanvas({
  plan,
  rooms,
  matchingIds,
  selected,
  search,
  disabled,
  onSelect,
  onMove,
  onChange,
  onEdit,
  onRemove,
}: {
  plan: SchoolPlan;
  rooms: RoomsRead[];
  matchingIds: ReadonlySet<string>;
  selected: string[];
  search: string;
  disabled: boolean;
  onSelect: (id: string) => void;
  onMove: (floorId: string | null, draggedId?: string) => void;
  onChange: (plan: SchoolPlan) => void;
  onEdit: (target: SchoolAreaTarget) => void;
  onRemove: (buildingId: string, floorId?: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const {
    compact,
    viewport,
    elements,
    pan,
    setPan,
    zoom,
    heights,
    minZoom,
    changeZoom,
    fitAll,
    reset,
    reveal,
  } = usePlanViewport(plan.buildings);
  const [panning, setPanning] = useState(false);
  const panStart = useRef<{
    pointer: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const hintId = useId();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [preview, setPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const drag = useRef<{
    pointer: number;
    id: string;
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);
  useEffect(() => {
    if (!disabled) return;
    drag.current = null;
    setPreview(null);
  }, [disabled]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const reset = () => {
      panStart.current = null;
      drag.current = null;
      setPanning(false);
      setPreview(null);
    };
    window.addEventListener("blur", reset, { signal });
    window.addEventListener("pagehide", reset, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) reset();
      },
      { signal },
    );
    return () => controller.abort();
  }, []);
  const result = search && matchingIds.size === 1 ? matchingIds.values().next().value : undefined;
  const selectedIds = new Set(selected);
  const narrowResults = compact && search && !selected.length;

  const revealed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (revealed.current === result) return;
    revealed.current = result;
    if (!result || !viewport.current) return;
    const target = [...viewport.current.querySelectorAll<HTMLElement>("[data-room]")].find(
      (el) => el.dataset.room === result,
    );
    if (target) reveal(target);
  }, [result, reveal, viewport]);
  const buildings = plan.buildings.map((item) =>
    preview?.id === item.id ? { ...item, x: preview.x, y: preview.y } : item,
  );
  const byId = new Map(rooms.map((room) => [room.id, room]));
  return (
    <div className="school-canvas-shell" data-compact={compact}>
      <div className="school-canvas-controls">
        <span className="school-local-note" id={hintId}>
          {t(compact ? "plan.mobileHint" : "plan.mapHint")}
        </span>
        {!compact && (
          <fieldset className="page-actions" aria-label={t("plan.canvasActions")}>
            <NavigationButton
              aria-label={t("copy.zoomOut")}
              disabled={zoom <= minZoom}
              onClick={() => changeZoom(-0.15)}
            >
              <Minus aria-hidden="true" />
            </NavigationButton>
            <span className="school-scale">{Math.round(zoom * 100)} %</span>
            <NavigationButton
              aria-label={t("copy.zoomIn")}
              disabled={zoom >= 1.75}
              onClick={() => changeZoom(0.15)}
            >
              <Plus aria-hidden="true" />
            </NavigationButton>
            <NavigationButton
              aria-label={t("copy.entirePlan")}
              title={t("copy.entirePlan")}
              onClick={fitAll}
            >
              <Maximize2 aria-hidden="true" />
            </NavigationButton>
            <NavigationButton
              disabled={disabled || !plan.buildings.length}
              aria-label={t("copy.arrangeBuildings")}
              title={t("copy.arrangeBuildings")}
              onClick={() => {
                reset();
                onChange({
                  ...plan,
                  buildings: plan.buildings.map((item, index) => ({
                    ...item,
                    x: 24 + (index % 3) * 350,
                    y: Math.min(
                      20000,
                      100 +
                        Math.floor(index / 3) * (Math.max(250, ...Object.values(heights)) + 160),
                    ),
                  })),
                });
              }}
            >
              <LayoutGrid aria-hidden="true" />
            </NavigationButton>
          </fieldset>
        )}
      </div>
      <section
        className="school-canvas-viewport"
        ref={viewport}
        aria-label={t("copy.scrollableSchoolPlan")}
        aria-describedby={hintId}
        tabIndex={compact ? undefined : 0}
        data-panning={panning}
        onFocus={(event) => {
          if (event.target !== event.currentTarget) reveal(event.target);
        }}
        onPointerDown={(event) => {
          if (compact || (event.button !== 0 && event.button !== 1)) return;
          if (
            event.button === 0 &&
            (event.target as Element).closest(".school-building, button, input")
          )
            return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          panStart.current = {
            pointer: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            left: pan.x,
            top: pan.y,
          };
          setPanning(true);
        }}
        onPointerMove={(event) => {
          const start = panStart.current;
          if (start?.pointer === event.pointerId)
            setPan(start.left + event.clientX - start.x, start.top + event.clientY - start.y);
        }}
        onLostPointerCapture={(event) => {
          if (drag.current?.pointer === event.pointerId) {
            drag.current = null;
            setPreview(null);
          }
          if (panStart.current?.pointer !== event.pointerId) return;
          panStart.current = null;
          setPanning(false);
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const delta: Record<string, [number, number]> = {
            ArrowLeft: [60, 0],
            ArrowRight: [-60, 0],
            ArrowUp: [0, 60],
            ArrowDown: [0, -60],
          };
          const movement = delta[event.key];
          if (!movement) return;
          event.preventDefault();
          setPan(pan.x + movement[0], pan.y + movement[1]);
        }}
      >
        <div
          className="school-canvas-world"
          style={
            compact ? undefined : { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }
          }
        >
          {buildings
            .filter(
              (building) =>
                !narrowResults ||
                building.floors.some((floor) => floor.roomIds.some((id) => matchingIds.has(id))),
            )
            .map((building) => (
              <section
                key={building.id}
                ref={(element) => {
                  if (element) elements.current.set(building.id, element);
                  else elements.current.delete(building.id);
                }}
                className="school-building"
                style={
                  compact ? undefined : { left: building.x, top: building.y, width: buildingWidth }
                }
                aria-label={t("copy.building2", { value0: building.name })}
              >
                <header>
                  <div>
                    <h4>{building.name}</h4>
                    <p>{t("plan.betweenFloors", { cost: displayCost(building.betweenFloors) })}</p>
                  </div>
                  {!compact && (
                    <NavigationButton
                      className="school-building-handle"
                      disabled={disabled}
                      aria-label={t("copy.moveBuilding", { value0: building.name })}
                      onKeyDown={(event) => {
                        const delta: Record<string, [number, number]> = {
                          ArrowLeft: [-20, 0],
                          ArrowRight: [20, 0],
                          ArrowUp: [0, -20],
                          ArrowDown: [0, 20],
                        };
                        const movement = delta[event.key];
                        if (!movement) return;
                        event.preventDefault();
                        setPan(pan.x, pan.y);
                        onChange({
                          ...plan,
                          buildings: plan.buildings.map((item) =>
                            item.id === building.id
                              ? {
                                  ...item,
                                  x: Math.min(20000, Math.max(24, item.x + movement[0])),
                                  y: Math.min(20000, Math.max(100, item.y + movement[1])),
                                }
                              : item,
                          ),
                        });
                      }}
                      onPointerDown={(event) => {
                        if (disabled || event.button !== 0) return;
                        event.preventDefault();
                        setPan(pan.x, pan.y);
                        event.currentTarget.setPointerCapture(event.pointerId);
                        drag.current = {
                          pointer: event.pointerId,
                          id: building.id,
                          x: building.x,
                          y: building.y,
                          startX: event.clientX,
                          startY: event.clientY,
                        };
                      }}
                      onPointerMove={(event) => {
                        const item = drag.current;
                        if (item?.id === building.id && item.pointer === event.pointerId)
                          setPreview({
                            id: item.id,
                            x: Math.min(
                              20000,
                              Math.max(24, item.x + (event.clientX - item.startX) / zoom),
                            ),
                            y: Math.min(
                              20000,
                              Math.max(100, item.y + (event.clientY - item.startY) / zoom),
                            ),
                          });
                      }}
                      onPointerUp={(event) => {
                        if (drag.current?.pointer !== event.pointerId) return;
                        const item = preview;
                        if (!disabled && item?.id === building.id)
                          onChange({
                            ...plan,
                            buildings: plan.buildings.map((building) =>
                              building.id === item.id
                                ? { ...building, x: item.x, y: item.y }
                                : building,
                            ),
                          });
                        drag.current = null;
                        setPreview(null);
                      }}
                      onPointerCancel={(event) => {
                        if (drag.current?.pointer !== event.pointerId) return;
                        drag.current = null;
                        setPreview(null);
                      }}
                    >
                      <GripVertical aria-hidden="true" />
                    </NavigationButton>
                  )}
                  <AreaMenu
                    name={building.name}
                    disabled={disabled}
                    editLabel={t("plan.editBuilding")}
                    removeLabel={t("plan.removeBuilding")}
                    edit={() => onEdit({ kind: "building", id: building.id })}
                    addFloor={
                      building.floors.length < 25
                        ? () => onEdit({ kind: "floor", buildingId: building.id })
                        : undefined
                    }
                    remove={() => onRemove(building.id)}
                  />
                </header>
                <div className="school-floors">
                  {building.floors
                    .filter(
                      (floor) => !narrowResults || floor.roomIds.some((id) => matchingIds.has(id)),
                    )
                    .sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
                    .map((floor) => {
                      const collapsed = floor.roomIds.filter(
                        (id, index) => index < 12 || selectedIds.has(id),
                      );
                      const hidden = floor.roomIds.length - collapsed.length;
                      const visible = search
                        ? floor.roomIds.filter((id) => matchingIds.has(id))
                        : expanded.has(floor.id)
                          ? floor.roomIds
                          : collapsed;
                      return (
                        <section
                          key={floor.id}
                          className="school-floor"
                          aria-label={t("copy.label", {
                            value0: building.name,
                            value1: floor.name,
                          })}
                          onDragOver={(event) => {
                            if (
                              !disabled &&
                              event.dataTransfer.types.includes("application/x-bod-school-room")
                            ) {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                            }
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (disabled) return;
                            const id = event.dataTransfer.getData("application/x-bod-school-room");
                            if (byId.has(id)) onMove(floor.id, id);
                          }}
                        >
                          <div className="school-floor-heading">
                            <div>
                              <h5>{floor.name}</h5>
                              <p>{t("plan.sameFloor", { cost: displayCost(floor.cost) })}</p>
                            </div>
                            {selected.some((id) => !floor.roomIds.includes(id)) && (
                              <NavigationButton
                                disabled={disabled}
                                aria-label={t("plan.placeOn", {
                                  count: selected.length,
                                  building: building.name,
                                  floor: floor.name,
                                })}
                                title={t("plan.placeHere", { count: selected.length })}
                                onClick={() => onMove(floor.id)}
                              >
                                <ArrowDownToLine aria-hidden="true" />
                              </NavigationButton>
                            )}
                            <AreaMenu
                              name={`${building.name}, ${floor.name}`}
                              disabled={disabled}
                              editLabel={t("plan.floorRule")}
                              removeLabel={t("plan.removeFloor")}
                              edit={() =>
                                onEdit({ kind: "floor", buildingId: building.id, id: floor.id })
                              }
                              remove={
                                building.floors.length > 1
                                  ? () => onRemove(building.id, floor.id)
                                  : undefined
                              }
                            />
                          </div>
                          <div className="school-room-chips">
                            {visible.map((id) => {
                              const room = byId.get(id);
                              return room ? (
                                <SchoolRoomChip
                                  key={id}
                                  room={room}
                                  selected={selectedIds.has(id)}
                                  disabled={disabled}
                                  onSelect={() => onSelect(id)}
                                />
                              ) : null;
                            })}
                          </div>
                          {!search && hidden > 0 && (
                            <NavigationButton
                              size="default"
                              onClick={() =>
                                setExpanded((previous) => {
                                  const next = new Set(previous);
                                  if (next.has(floor.id)) next.delete(floor.id);
                                  else next.add(floor.id);
                                  return next;
                                })
                              }
                            >
                              {expanded.has(floor.id)
                                ? t("copy.showLess")
                                : t("copy.moreRooms", {
                                    value0: hidden,
                                  })}
                            </NavigationButton>
                          )}
                          {!floor.roomIds.length && (
                            <p>{t(compact ? "plan.emptyFloor" : "copy.dropRoomsHere")}</p>
                          )}
                        </section>
                      );
                    })}
                </div>
              </section>
            ))}
        </div>
      </section>
    </div>
  );
}
