import type { RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../transfers/hooks/useTransferSetup";
import type { SchoolAreaTarget } from "./SchoolAreaDialog";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  Dialog,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  Input,
  NavigationButton,
  Select,
  searchText,
  useConfirm,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Download, Ellipsis, Undo2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { displayCost } from "../transfers/connections";
import { SchoolAreaDialog } from "./SchoolAreaDialog";
import { SchoolCanvas } from "./SchoolCanvas";
import { SchoolPlanList } from "./SchoolPlanList";
import { placeRooms, planLocations } from "./school-plan";

export function SchoolPlanEditor({
  setup,
  rooms,
  existing,
}: {
  setup: ReturnType<typeof useTransferSetup>;
  rooms: RoomsRead[];
  existing: boolean;
}) {
  const { t } = useTranslation("rooms");
  const { t: coreT } = useTranslation();
  const [view, setView] = useState("list");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState<SchoolAreaTarget | null>(null);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const { plan } = setup;
  const disabled = setup.save.submittedAt > 0;
  const locations = planLocations(plan);
  const unplaced = rooms.filter((room) => !locations.has(room.id));
  const matches = unplaced.filter((room) =>
    searchText(`${room.code} ${room.name ?? ""}`).includes(searchText(search)),
  );
  const pages = Math.max(1, Math.ceil(matches.length / 12));
  const currentPage = Math.min(page, pages - 1);
  const visible = matches.slice(currentPage * 12, (currentPage + 1) * 12);
  const select = (id: string) =>
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  const move = (floorId: string | null, draggedId?: string) => {
    if (disabled) return;
    const ids = draggedId && !selected.includes(draggedId) ? [draggedId] : selected;
    if (!ids.length || ids.some((id) => !rooms.some((room) => room.id === id))) return;
    setup.changePlan(placeRooms(plan, ids, floorId));
    setSelected([]);
    setDestination("");
  };
  const remove = (buildingId: string, floorId?: string) => {
    const building = plan.buildings.find((item) => item.id === buildingId);
    if (!building) return;
    const area = floorId ? building.floors.find((item) => item.id === floorId) : building;
    if (!area) return;
    confirm({
      title: t("plan.removeTitle", { name: area.name }),
      description: t("plan.removeHint"),
      confirmLabel: t("plan.remove"),
      destructive: true,
      onConfirm: () => {
        setup.changePlan(
          floorId
            ? {
                ...plan,
                buildings: plan.buildings.map((item) =>
                  item.id === buildingId
                    ? { ...item, floors: item.floors.filter((floor) => floor.id !== floorId) }
                    : item,
                ),
              }
            : {
                ...plan,
                buildings: plan.buildings.filter((item) => item.id !== buildingId),
                links: plan.links.filter(
                  (item) => item.from !== buildingId && item.to !== buildingId,
                ),
              },
        );
        setSelected([]);
      },
    });
  };
  return (
    <div className="ui-stack school-plan-editor">
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={disabled || plan.buildings.length >= 30}
          onClick={() => setTarget({ kind: "building" })}
        >
          {t("plan.addBuilding")}
        </Button>
        <NavigationButton
          size="default"
          aria-label={t("plan.options")}
          onClick={() => setOptionsOpen(true)}
        >
          <Ellipsis aria-hidden="true" />
        </NavigationButton>
        <NavigationButton
          size="default"
          aria-label={t("plan.undo")}
          disabled={disabled || !setup.canUndo}
          onClick={() => {
            setup.undo();
            setSelected([]);
          }}
        >
          <Undo2 aria-hidden="true" />
        </NavigationButton>
      </div>
      <ChoiceGroup
        label={t("plan.view")}
        value={view}
        onChange={setView}
        options={[
          { value: "list", label: t("plan.list") },
          { value: "map", label: t("plan.map") },
        ]}
      />
      {error && <ErrorState title={t("plan.importFailed")} message={error} />}
      {setup.localNotice && <p role="status">{setup.localNotice}</p>}
      {plan.buildings.length === 0 ? (
        <EmptyState title={t("plan.emptyTitle")} description={t("plan.emptyHint")} />
      ) : (
        <>
          <Input
            label={t("plan.search")}
            value={search}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
          />
          {selected.length > 0 && (
            <section className="ui-stack" aria-label={t("plan.selection")}>
              <ValueGroup>
                <ValueText>{t("plan.selectedCount", { count: selected.length })}</ValueText>
              </ValueGroup>
              <div className="ui-form-grid" data-layout="filters">
                <Select
                  label={t("plan.destination")}
                  value={destination}
                  onValueChange={setDestination}
                  disabled={disabled}
                >
                  <option value="">{t("plan.chooseFloor")}</option>
                  {plan.buildings.flatMap((building) =>
                    building.floors.map((floor) => (
                      <option key={floor.id} value={floor.id}>
                        {t("plan.floorLocation", { building: building.name, floor: floor.name })}
                      </option>
                    )),
                  )}
                  <option value="unplaced">{t("plan.unplace")}</option>
                </Select>
                <Button
                  disabled={disabled || !destination}
                  onClick={() => move(destination === "unplaced" ? null : destination)}
                >
                  {t("plan.applyPlacement")}
                </Button>
                <NavigationButton
                  size="default"
                  aria-label={t("plan.clearSelection")}
                  onClick={() => {
                    setSelected([]);
                    setDestination("");
                  }}
                >
                  {t("plan.clearSelection")}
                </NavigationButton>
              </div>
            </section>
          )}
          {unplaced.length > 0 && (
            <details open>
              <DisclosureSummary>
                {t("plan.unplacedCount", { count: unplaced.length })}
              </DisclosureSummary>
              <div className="ui-stack">
                <p>{t("plan.assignHint")}</p>
                <NavigationButton
                  size="default"
                  aria-label={t("plan.selectMatches")}
                  disabled={disabled || !matches.length}
                  onClick={() =>
                    setSelected((previous) => [
                      ...new Set([...previous, ...matches.map((room) => room.id)]),
                    ])
                  }
                >
                  {t("plan.selectMatches")}
                </NavigationButton>
                <div className="school-room-list">
                  {visible.map((room) => (
                    <Checkbox
                      key={room.id}
                      label={
                        room.name && room.name !== room.code
                          ? t("plan.roomName", { code: room.code, name: room.name })
                          : room.code
                      }
                      checked={selected.includes(room.id)}
                      disabled={disabled}
                      onChange={() => select(room.id)}
                    />
                  ))}
                </div>
                {!matches.length && <p>{t("plan.noMatches")}</p>}
                {pages > 1 && (
                  <div className="page-actions">
                    <NavigationButton
                      size="default"
                      aria-label={coreT("pagination.previous")}
                      disabled={currentPage === 0}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      {coreT("pagination.previous")}
                    </NavigationButton>
                    <ValueText>
                      {t("plan.page", { current: currentPage + 1, total: pages })}
                    </ValueText>
                    <NavigationButton
                      size="default"
                      aria-label={coreT("pagination.next")}
                      disabled={currentPage + 1 >= pages}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      {coreT("pagination.next")}
                    </NavigationButton>
                  </div>
                )}
              </div>
            </details>
          )}
          {view === "list" ? (
            <SchoolPlanList
              plan={plan}
              rooms={rooms}
              selected={selected}
              search={search}
              disabled={disabled}
              onSelect={select}
              onMove={move}
              onEdit={setTarget}
              onRemove={remove}
            />
          ) : (
            <div className="school-plan-map">
              <SchoolCanvas
                plan={plan}
                rooms={rooms}
                selected={selected}
                search={search}
                disabled={disabled}
                onSelect={select}
                onMove={move}
                onChange={setup.changePlan}
                onEdit={setTarget}
                onRemove={remove}
              />
            </div>
          )}
        </>
      )}
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (event) => {
          const input = event.currentTarget;
          const chosen = input.files?.[0];
          if (!chosen) return;
          try {
            if (chosen.size > 2_000_000) throw new Error(t("plan.fileTooLarge"));
            setup.importPlan(await chosen.text());
            setError("");
            setSelected([]);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : t("plan.invalidFile"));
          } finally {
            input.value = "";
          }
        }}
      />
      {optionsOpen &&
        createPortal(
          <Dialog open title={t("plan.options")} onClose={() => setOptionsOpen(false)} showCancel>
            <div className="ui-stack">
              <div className="page-actions">
                <Button
                  variant="secondary"
                  disabled={!plan.buildings.length}
                  onClick={setup.exportPlan}
                >
                  <Download aria-hidden="true" />
                  {t("plan.export")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => file.current?.click()}
                >
                  <Upload aria-hidden="true" />
                  {t("plan.import")}
                </Button>
              </div>
              {plan.buildings.length > 1 && (
                <Button
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => setTarget({ kind: "betweenBuildings" })}
                >
                  {t("plan.betweenBuildings", { cost: displayCost(plan.betweenBuildings) })}
                </Button>
              )}
              {existing && (
                <>
                  <Checkbox
                    label={t("plan.recompute")}
                    checked={setup.applyExisting}
                    disabled={disabled}
                    onChange={(event) => setup.changeApplyExisting(event.target.checked)}
                  />
                  <p>
                    {t(
                      setup.applyExisting
                        ? "plan.recomputeHint"
                        : setup.hasBaseline
                          ? "plan.baselineHint"
                          : "plan.keepExistingHint",
                    )}
                  </p>
                </>
              )}
              <p>{t("plan.storageHint")}</p>
            </div>
          </Dialog>,
          document.body,
        )}
      {target &&
        createPortal(
          <SchoolAreaDialog
            plan={plan}
            target={target}
            onSave={setup.changePlan}
            onClose={() => setTarget(null)}
          />,
          document.body,
        )}
    </div>
  );
}
