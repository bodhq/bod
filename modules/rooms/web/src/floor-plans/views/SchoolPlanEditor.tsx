import type { RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../../transfers/hooks/useTransferSetup";
import type { SchoolAreaTarget } from "../components/SchoolAreaDialog";

import {
  Button,
  CancelButton,
  Checkbox,
  DetailSection,
  Dialog,
  DialogActions,
  EmptyState,
  ErrorState,
  FileInput,
  Input,
  LoadMore,
  NavigationButton,
  Select,
  Stack,
  textMatcher,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { Download, Plus, SearchX, Settings2, Undo2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BuildingLinks } from "../components/BuildingLinks";
import { SchoolAreaDialog } from "../components/SchoolAreaDialog";
import { SchoolCanvas } from "../components/SchoolCanvas";
import { SchoolPlanList } from "../components/SchoolPlanList";
import { placeRooms, planLocations } from "../school-plan";

export function SchoolPlanEditor({
  setup,
  rooms,
  view,
}: {
  view: string;
  setup: ReturnType<typeof useTransferSetup>;
  rooms: RoomsRead[];
}) {
  const { t } = useTranslation("rooms");
  const { t: coreT } = useTranslation();
  const [placing, setPlacing] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(12);
  const [target, setTarget] = useState<SchoolAreaTarget | null>(null);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const { plan } = setup;
  const disabled = setup.save.submittedAt > 0;
  const locations = planLocations(plan);
  const needle = search.trim();
  const matchesRoom = textMatcher(needle);
  const filtered = needle ? rooms.filter((room) => matchesRoom(room.code, room.name)) : rooms;
  const matchingIds = new Set(filtered.map((room) => room.id));
  const hiddenCount = selected.filter((id) => !matchingIds.has(id)).length;
  const matches = filtered.filter((room) => !locations.has(room.id));
  const showPlan = !needle || selected.length > 0 || filtered.length > matches.length;
  const selectedIds = new Set(selected);
  const visible = matches.filter((room, index) => index < limit || selectedIds.has(room.id));
  const select = (id: string) =>
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  const changesFloor = (ids: string[], floorId: string | null) =>
    ids.some((id) => (locations.get(id)?.floor.id ?? null) !== floorId);
  const move = (floorId: string | null, draggedId?: string) => {
    if (disabled) return;
    const ids = draggedId && !selected.includes(draggedId) ? [draggedId] : selected;
    if (!changesFloor(ids, floorId) || ids.some((id) => !rooms.some((room) => room.id === id)))
      return;
    setup.changePlan(placeRooms(plan, ids, floorId));
    setSelected([]);
    setDestination("");
    setPlacing(false);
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
      <div className="school-plan-tools">
        {view === "links" && <p className="school-local-note">{t("plan.linksHint")}</p>}
        {view !== "links" && plan.buildings.length > 0 && (
          <Input
            type="search"
            aria-label={t("plan.search")}
            placeholder={t("plan.search")}
            value={search}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            onChange={(event) => {
              setSearch(event.target.value);
              setLimit(12);
            }}
          />
        )}
        <div className="page-actions">
          {selected.length > 0 && view !== "links" ? (
            <>
              <Button
                disabled={disabled}
                onClick={() => {
                  setDestination("");
                  setPlacing(true);
                }}
              >
                {t("plan.openPlacement", { count: selected.length })}
              </Button>
              <NavigationButton
                aria-label={t("plan.clearSelection")}
                title={t("plan.clearSelection")}
                onClick={() => {
                  setSelected([]);
                  setDestination("");
                }}
              >
                <X aria-hidden="true" />
              </NavigationButton>
            </>
          ) : (
            view !== "links" && (
              <Button
                variant="secondary"
                disabled={disabled || plan.buildings.length >= 30}
                onClick={() => setTarget({ kind: "building" })}
              >
                <Plus aria-hidden="true" />
                {t("plan.addBuilding")}
              </Button>
            )
          )}
          <NavigationButton
            aria-label={t("plan.undo")}
            title={t("plan.undo")}
            disabled={disabled || !setup.canUndo}
            onClick={() => {
              setup.undo();
              setSelected([]);
              setDestination("");
            }}
          >
            <Undo2 aria-hidden="true" />
          </NavigationButton>
          <NavigationButton
            aria-label={t("plan.options")}
            title={t("plan.options")}
            onClick={() => {
              setError("");
              setOptionsOpen(true);
            }}
          >
            <Settings2 aria-hidden="true" />
          </NavigationButton>
        </div>
      </div>
      {placing &&
        createPortal(
          <Dialog open title={t("plan.placeTitle")} onClose={() => setPlacing(false)}>
            <section className="ui-stack" aria-label={t("plan.selection")}>
              <DetailSection title={t("plan.selectedCount", { count: selected.length })}>
                <ul className="school-plan-selection">
                  {rooms
                    .filter((room) => selectedIds.has(room.id))
                    .map((room) => (
                      <li key={room.id}>{room.code}</li>
                    ))}
                </ul>
              </DetailSection>
              <Stack>
                <Select
                  searchable
                  label={t("plan.destination")}
                  value={destination}
                  onValueChange={setDestination}
                  disabled={disabled}
                >
                  <option value="">{t("plan.chooseFloor")}</option>
                  {plan.buildings.flatMap((building) =>
                    building.floors
                      .filter((floor) => changesFloor(selected, floor.id))
                      .map((floor) => (
                        <option data-category={building.name} key={floor.id} value={floor.id}>
                          {t("plan.floorLocation", { building: building.name, floor: floor.name })}
                        </option>
                      )),
                  )}
                  {changesFloor(selected, null) && (
                    <option value="unplaced">{t("plan.unplace")}</option>
                  )}
                </Select>
              </Stack>
              <DialogActions>
                <div className="page-actions">
                  <CancelButton onClick={() => setPlacing(false)}>
                    {coreT("common.cancel")}
                  </CancelButton>
                  <Button
                    disabled={disabled || !destination}
                    onClick={() => move(destination === "unplaced" ? null : destination)}
                  >
                    {t("plan.applyPlacement")}
                  </Button>
                </div>
              </DialogActions>
            </section>
          </Dialog>,
          document.body,
        )}
      {setup.localNotice && <p role="status">{setup.localNotice}</p>}
      {view === "links" ? (
        <BuildingLinks
          plan={plan}
          disabled={disabled}
          onEdit={setTarget}
          onChange={setup.changePlan}
        />
      ) : plan.buildings.length === 0 ? (
        <EmptyState title={t("plan.emptyTitle")} description={t("plan.emptyHint")} />
      ) : (
        <>
          {needle && (
            <div className="school-plan-results">
              <span role="status">
                {filtered.length
                  ? t("plan.foundCount", { count: filtered.length })
                  : t("overview.noMatch")}
                {hiddenCount > 0 && (
                  <strong>{t("plan.hiddenCount", { count: hiddenCount })}</strong>
                )}
              </span>
              <NavigationButton
                aria-label={t("plan.clearSearch")}
                title={t("plan.clearSearch")}
                onClick={() => setSearch("")}
              >
                <SearchX aria-hidden="true" />
              </NavigationButton>
            </div>
          )}
          {matches.length > 0 && (
            <DetailSection title={t("plan.unplacedCount", { count: matches.length })}>
              <Stack>
                <p>{t("plan.assignHint")}</p>
                <NavigationButton
                  size="default"
                  aria-label={t("plan.selectMatches")}
                  disabled={disabled}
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
                <LoadMore
                  loaded={visible.length}
                  hasMore={visible.length < matches.length}
                  onLoad={() => setLimit(visible.length + 12)}
                />
              </Stack>
            </DetailSection>
          )}
          {!showPlan ? null : view === "list" ? (
            <SchoolPlanList
              plan={plan}
              rooms={filtered}
              selected={selected}
              search={needle}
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
                matchingIds={matchingIds}
                selected={selected}
                search={needle}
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
      <FileInput
        ref={file}
        accept="application/json,.json"
        onFiles={async ([chosen]) => {
          if (!chosen) return;
          try {
            if (chosen.size > 2_000_000) throw new Error(t("plan.fileTooLarge"));
            setup.importPlan(await chosen.text());
            setError("");
            setSelected([]);
            setDestination("");
            setSearch("");
            setOptionsOpen(false);
          } catch (cause) {
            setError(
              cause instanceof Error && cause.name === "Error"
                ? cause.message
                : t("plan.invalidFile"),
            );
          }
        }}
      />
      {optionsOpen &&
        createPortal(
          <Dialog open title={t("plan.options")} onClose={() => setOptionsOpen(false)} showCancel>
            <Stack>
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
              {error && <ErrorState title={t("plan.importFailed")} message={error} />}
              <p>{t("plan.storageHint")}</p>
            </Stack>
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
