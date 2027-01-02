import type { Period } from "../../availability/components/RoomPeriod";

import {
  ActionDropdown,
  Button,
  CreateButton,
  Dialog,
  Distribution,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MenuAction,
  NavigationButton,
  NoResults,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  request,
  resourcePath,
  rowLabel,
  Select,
  Stack,
  StepProgress,
  TaskPage,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { CalendarSearch, Ellipsis, SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";

import { RoomFinder } from "../../availability/views/RoomFinder";
import { BuildingSelector } from "../components/BuildingSelector";
import { RoomDetails } from "../components/RoomDetails";
import { RoomEditor } from "../components/RoomEditor";
import { RoomList } from "../components/RoomList";
import { RoomTypes } from "../components/RoomTypes";
import { useRoomStudio } from "../hooks/useRoomStudio";

export function RoomStudio() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("rooms");
  const studio = useRoomStudio();
  const [origin] = useQueryValue("roomOrigin");
  const [typesOpen, setTypesOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState<boolean>();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [tool, setTool] = useQueryValue("roomTool");
  const {
    getResource,
    refresh,
    queries,
    room,
    roomType,
    selectedRow,
    rooms,
    types,
    search,
    setSearch,
    type,
    setType,
    capacity,
    setCapacity,
    editor,
    setEditor,
    typeOpen,
    setTypeOpen,
    directory,
    locations,
    building,
    setBuilding,
  } = studio;
  if (queries.some((query) => query.isLoading))
    return <LoadingState layout="canvas">{t("overview.loading")}</LoadingState>;
  if (queries.some((query) => query.isError))
    return (
      <ErrorState
        title={t("overview.failed")}
        error={queries.find((query) => query.isError)?.error}
        onRetry={() => Promise.all(queries.map((query) => query.refetch()))}
      />
    );
  const filtered = !!type || Number(capacity) > 0;
  const expanded = filtersOpen ?? filtered;
  const selected = studio.selected ?? selectedRow;
  const finding = tool === "availability";
  const pendingRoom = room.isError ? (
    <ErrorState error={room.error} onRetry={() => room.refetch()} />
  ) : !room.data ? (
    <LoadingState layout="detail" />
  ) : null;
  const renderDetail = (period?: Period) =>
    selected && (
      <Dialog
        open
        showCancel
        size="wide"
        title={[...new Set([selected.code, rowLabel(selected)])].filter(Boolean).join(" · ")}
        description={studio.locationFor(selected) ?? t("directory.unplaced")}
        cancelLabel={t(
          finding
            ? "finder.backToResults"
            : origin === "buildings"
              ? "directory.fromBuilding"
              : "detail.back",
        )}
        onClose={() =>
          studio.setSelectedId("", {
            section: "",
            roomOrigin: "",
            ...(!finding && origin === "buildings" ? { evidence: "buildings" } : {}),
          })
        }
      >
        {pendingRoom ?? <RoomDetails model={studio} initialPeriod={period} />}
      </Dialog>
    );
  const management = (
    <ActionDropdown
      contextual
      lazy
      label={t("directory.manage")}
      align="end"
      trigger={(props) => (
        <NavigationButton
          {...props}
          aria-label={t("directory.manage")}
          title={t("directory.manage")}
        >
          <Ellipsis aria-hidden="true" />
        </NavigationButton>
      )}
    >
      {(close) => (
        <>
          <MenuAction
            aria-label={t("types.title")}
            onClick={() => {
              close();
              setTypesOpen(true);
            }}
          >
            {t("types.title")}
          </MenuAction>
          {!!rooms.length && (
            <MenuAction
              aria-label={t("overview.summary")}
              onClick={() => {
                close();
                setSummaryOpen(true);
              }}
            >
              {t("overview.summary")}
            </MenuAction>
          )}
        </>
      )}
    </ActionDropdown>
  );
  return (
    <section className="ui-stack">
      <Panel className="ui-stack room-search">
        <PanelHeader
          variant="page"
          title={t("directory.overview")}
          description={t("directory.overviewHint")}
        />
        {locations.length > 1 && (
          <BuildingSelector locations={locations} building={building} setBuilding={setBuilding} />
        )}
        {!rooms.length && <PanelToolbar>{management}</PanelToolbar>}
        {rooms.length > 0 && (
          <div className="room-filter-bar ui-filter-surface" data-expanded={expanded || undefined}>
            <Input
              ref={searchRef}
              type="search"
              label={t("overview.search")}
              placeholder={t("overview.searchHint")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Select
              label={t("overview.type")}
              value={type}
              onValueChange={(value) => setType(value)}
            >
              <option value="">{t("overview.allTypes")}</option>
              {types.map((row) => (
                <option key={String(row.code)} value={String(row.code)}>
                  {rowLabel(row)}
                </option>
              ))}
            </Select>
            <Input
              label={t("overview.capacity")}
              type="number"
              min={1}
              step={1}
              placeholder={t("overview.anyCapacity")}
              value={capacity === "0" ? "" : capacity}
              onChange={(e) => setCapacity(e.target.value, {}, { replace: true })}
            />
            <div className="room-filter-tools ui-field-actions">
              <NavigationButton
                aria-label={t("directory.find")}
                title={t("directory.find")}
                onClick={() => setTool("availability")}
              >
                <CalendarSearch aria-hidden="true" />
              </NavigationButton>
              <NavigationButton
                aria-label={t("directory.filters")}
                data-filter-toggle=""
                aria-expanded={expanded}
                onClick={() => setFiltersOpen(!expanded)}
                title={t("directory.filters")}
              >
                <SlidersHorizontal aria-hidden="true" />
              </NavigationButton>
              {!!types.length && (
                <CreateButton onClick={() => setEditor({})}>{t("overview.create")}</CreateButton>
              )}
              {management}
            </div>
          </div>
        )}

        {filtered && !expanded && !!directory.length && (
          <div className="room-filter-summary page-actions">
            <ValueGroup>
              {type && <ValueText kind="room">{studio.typeName(type)}</ValueText>}
              {Number(capacity) > 0 && (
                <ValueText kind="group">
                  {t("overview.capacity")} {capacity}
                </ValueText>
              )}
            </ValueGroup>
            <Button
              variant="secondary"
              onClick={() => {
                setType("", { minimumCapacity: "" });
                searchRef.current?.focus();
              }}
            >
              {t("directory.clearCriteria")}
            </Button>
          </div>
        )}
        {rooms.length > 0 && !directory.length && (
          <NoResults
            searchRef={searchRef}
            title={t("overview.noMatch")}
            description={t("overview.noMatchHint")}
            onClear={studio.clearFilters}
            clearLabel={t("finder.clear")}
          />
        )}
      </Panel>
      {!!directory.length && <RoomList model={studio} />}
      {!rooms.length && (
        <Panel stack>
          <StepProgress
            steps={[t("setup.type"), t("setup.room"), t("setup.transfers")]}
            current={types.length ? 1 : 0}
          />
          <EmptyState
            title={t(types.length ? "setup.firstRoom" : "setup.firstType")}
            description={t(types.length ? "setup.roomHint" : "setup.typeHint")}
            action={
              <CreateButton onClick={() => (types.length ? setEditor({}) : setTypeOpen({}))}>
                {t(types.length ? "overview.create" : "setup.createType")}
              </CreateButton>
            }
          />
        </Panel>
      )}
      {finding ? (
        <RoomFinder
          renderDetail={renderDetail}
          model={studio}
          initial={{ q: search, type, capacity: capacity === "0" ? "1" : capacity }}
          onClose={() => setTool("")}
        />
      ) : (
        renderDetail()
      )}
      <Dialog
        open={summaryOpen}
        title={t("overview.summary")}
        onClose={() => setSummaryOpen(false)}
        showCancel
      >
        <Stack>
          <ValueGroup>
            <ValueText>{t("types.count", { count: rooms.length })}</ValueText>
            <ValueText tone="success">
              {t("overview.activeCount", {
                count: rooms.filter((row) => row.is_active !== false).length,
              })}
            </ValueText>
            <ValueText>
              {t("room.capacity", {
                count: rooms.reduce((sum, row) => sum + Number(row.capacity ?? 0), 0),
              })}
            </ValueText>
          </ValueGroup>
          <Distribution
            label={t("overview.byType")}
            items={types.map((row) => ({
              id: String(row.code),
              label: rowLabel(row),
              value: rooms.filter((room) => room.room_type_code === row.code).length,
            }))}
          />
        </Stack>
      </Dialog>
      <TaskPage
        open={typesOpen}
        title={t("types.title")}
        description={t("types.description")}
        onClose={() => setTypesOpen(false)}
      >
        <RoomTypes model={studio} />
        <div className="form-actions">
          <CreateButton onClick={() => setTypeOpen({})}>{t("types.create")}</CreateButton>
        </div>
      </TaskPage>
      {editor?.row && pendingRoom ? (
        <Dialog
          open
          dismissOnBackdrop
          showCancel
          title={t("room.edit")}
          onClose={() => setEditor(null)}
        >
          {pendingRoom}
        </Dialog>
      ) : (
        editor && (
          <RoomEditor
            key={String(editor.row?.id ?? "new")}
            initial={editor.row ? room.data : undefined}
            types={types}
            onClose={() => setEditor(null)}
            onSave={async (values) => {
              const resource = getResource("rooms");
              if (editor.row && resource.parsePatch)
                await request("PATCH", resourcePath(resource, editor.row), {
                  body: resource.parsePatch(values),
                });
              else await request("POST", resource.path, { body: resource.parseCreate(values) });
              await refresh();
              setEditor(null);
            }}
          />
        )
      )}
      {typeOpen && (
        <RecordDialog
          title={t(typeOpen.row ? "types.edit" : "types.create")}
          editing={!!typeOpen.row}
          initial={roomType.data ?? {}}
          placeholder={
            typeOpen.row &&
            (roomType.isError ? (
              <ErrorState error={roomType.error} onRetry={() => roomType.refetch()} />
            ) : !roomType.data ? (
              <LoadingState layout="detail" />
            ) : null)
          }
          fields={getResource("room_types").fields.filter(
            (field) => !typeOpen.row || field.name !== "code",
          )}
          onClose={() => setTypeOpen(null)}
          onSave={async (body) => {
            const resource = getResource("room_types");
            if (typeOpen.row && resource.parsePatch)
              await request("PATCH", resourcePath(resource, typeOpen.row), {
                body: resource.parsePatch(body),
              });
            else await request("POST", resource.path, { body: resource.parseCreate(body) });
            await refresh();
            setTypeOpen(null);
          }}
        />
      )}
    </section>
  );
}
