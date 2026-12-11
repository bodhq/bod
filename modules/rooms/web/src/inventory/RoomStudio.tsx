import {
  Button,
  Dialog,
  DialogActions,
  DisclosureSummary,
  Distribution,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordDialog,
  request,
  resourcePath,
  rowLabel,
  Select,
  StepProgress,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { RoomFinder } from "../availability/RoomFinder";
import { RoomDetails } from "./RoomDetails";
import { RoomEditor } from "./RoomEditor";
import { RoomList } from "./RoomList";
import { RoomTypes } from "./RoomTypes";
import { useRoomStudio } from "./useRoomStudio";

export function RoomStudio() {
  const { t } = useTranslation("rooms");
  const studio = useRoomStudio();
  const [typesOpen, setTypesOpen] = useState(false);
  const [finder, setFinder] = useState(false);
  const {
    getResource,
    refresh,
    queries,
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
    selected,
    visible,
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
  if (finder)
    return (
      <RoomFinder
        types={types}
        onClose={() => setFinder(false)}
        onRoom={(id) => {
          studio.setSelectedId(id);
          setFinder(false);
        }}
      />
    );
  return (
    <section className="ui-stack">
      {selected ? (
        <RoomDetails model={studio} />
      ) : (
        <>
          <Panel className="ui-stack">
            <PanelHeader
              title={t("overview.title")}
              actions={
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setFinder(true)}>
                    {t("finder.title")}
                  </Button>
                  <Button variant="secondary" onClick={() => setTypesOpen(true)}>
                    {t("types.title")}
                  </Button>
                  {types.length > 0 && (
                    <Button onClick={() => setEditor({})}>{t("overview.create")}</Button>
                  )}
                </div>
              }
            />
            {rooms.length > 0 && (
              <details>
                <DisclosureSummary tabIndex={0}>{t("overview.summary")}</DisclosureSummary>
                <div className="ui-stack">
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
                </div>
              </details>
            )}
            {rooms.length > 0 && (
              <div className="ui-form-grid" data-layout="filters">
                <Input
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
                <Select
                  label={t("overview.capacity")}
                  value={capacity}
                  onValueChange={(value) => setCapacity(value)}
                >
                  {[0, 12, 16, 24, 30, 40].map((size) => (
                    <option key={size} value={String(size)}>
                      {size ? t("room.capacity", { count: size }) : t("overview.anyCapacity")}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <RoomList model={studio} />
            {rooms.length > 0 && !visible.length && (
              <EmptyState title={t("overview.noMatch")} description={t("overview.noMatchHint")} />
            )}
          </Panel>
          {!rooms.length && (
            <Panel className="ui-stack">
              <StepProgress
                steps={[t("setup.type"), t("setup.room"), t("setup.transfers")]}
                current={types.length ? 1 : 0}
              />
              <EmptyState
                title={t(types.length ? "setup.firstRoom" : "setup.firstType")}
                description={t(types.length ? "setup.roomHint" : "setup.typeHint")}
                action={
                  <Button onClick={() => (types.length ? setEditor({}) : setTypeOpen({}))}>
                    {t(types.length ? "overview.create" : "setup.createType")}
                  </Button>
                }
              />
            </Panel>
          )}
        </>
      )}
      <Dialog
        open={typesOpen}
        title={t("types.title")}
        description={t("types.description")}
        onClose={() => setTypesOpen(false)}
        showCancel
      >
        <RoomTypes model={studio} />
        <DialogActions>
          <div className="form-actions">
            <Button onClick={() => setTypeOpen({})}>{t("types.create")}</Button>
          </div>
        </DialogActions>
      </Dialog>
      {editor && (
        <RoomEditor
          key={String(editor.row?.id ?? "new")}
          initial={editor.row}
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
      )}
      {typeOpen && (
        <RecordDialog
          title={t(typeOpen.row ? "types.edit" : "types.create")}
          editing={!!typeOpen.row}
          initial={typeOpen.row ?? {}}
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
