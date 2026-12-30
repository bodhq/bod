import type { Row } from "@bod/core";

import {
  ActionDropdown,
  Button,
  CreateButton,
  contextSurface,
  EmptyState,
  ErrorState,
  Input,
  ItemTitle,
  LoadingState,
  MenuAction,
  NavigationButton,
  NoResults,
  Panel,
  PanelHeader,
  PanelToolbar,
  patchRow,
  RecordDialog,
  request,
  Stack,
  searchText,
  useConfirm,
  useQueryValue,
  useRecordCatalog,
  useRemoveRecord,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { Building2, Ellipsis, Layers, Users } from "lucide-react";
import { useRef, useState } from "react";

import { useSchoolSpaces } from "../hooks/useSchoolSpaces";
import { RoomIdentity } from "./RoomList";

type Editor = { kind: "buildings" | "building_floors"; row?: Row; parent?: string };

export function BuildingDirectory() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("rooms");
  const { queries, campus, floorById } = useSchoolSpaces();
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const removeRecord = useRemoveRecord();
  const confirm = useConfirm();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [search, writeSearch] = useQueryValue("buildingSearch");
  const [, setEvidence] = useQueryValue("evidence");
  const query = searchText(search.trim());
  const buildings = campus.flatMap((building) => {
    const location = [building.code, building.name, building.row.address].filter(Boolean).join(" ");
    if (!query || searchText(location).includes(query)) return [building];
    const floors = building.floors.flatMap((floor) => {
      if (searchText(floor.name).includes(query)) return [floor];
      const rooms = floor.rooms.filter((room) =>
        searchText([room.code, room.name].join(" ")).includes(query),
      );
      return rooms.length ? [{ ...floor, rooms }] : [];
    });
    return floors.length ? [{ ...building, floors }] : [];
  });
  const resource = editor && getResource(editor.kind);
  if (queries.some((item) => item.isLoading)) return <LoadingState layout="canvas" />;
  const failed = queries.find((item) => item.isError);
  if (failed)
    return (
      <ErrorState
        error={failed.error}
        onRetry={() => Promise.all(queries.map((item) => item.refetch()))}
      />
    );
  const editTitle = (kind: Editor["kind"]) =>
    t(kind === "buildings" ? "copy.editBuildingAction" : "copy.editFloor");
  function actions(kind: Editor["kind"], row: Row, name: string) {
    const label = t("campus.manage", { name });
    const remove = t(kind === "buildings" ? "campus.removeBuilding" : "campus.removeFloor");
    return (
      <ActionDropdown
        contextual
        lazy
        label={label}
        align="end"
        trigger={(props) => (
          <NavigationButton {...props} title={label} aria-label={label}>
            <Ellipsis aria-hidden="true" />
          </NavigationButton>
        )}
      >
        {(close) => (
          <>
            <MenuAction
              aria-label={editTitle(kind)}
              onClick={() => {
                close();
                setEditor({ kind, row });
              }}
            >
              {editTitle(kind)}
            </MenuAction>
            <MenuAction
              aria-label={remove}
              tone="danger"
              onClick={() => {
                close();
                confirm({
                  title: remove,
                  description: t("campus.remove", { name }),
                  confirmLabel: remove,
                  destructive: true,
                  feedback: "removed",
                  onConfirm: async () => {
                    await removeRecord(getResource(kind), row);
                  },
                });
              }}
            >
              {remove}
            </MenuAction>
          </>
        )}
      </ActionDropdown>
    );
  }
  const addBuilding = (
    <CreateButton onClick={() => setEditor({ kind: "buildings" })}>
      {t("copy.newBuilding")}
    </CreateButton>
  );
  return (
    <Stack>
      <Panel>
        <PanelHeader
          variant="page"
          title={t("copy.buildings")}
          description={t("copy.buildingsHint")}
        />
        {campus.length ? (
          <PanelToolbar actions={addBuilding}>
            <Input
              ref={searchRef}
              type="search"
              aria-label={t("campus.find")}
              placeholder={t("campus.find")}
              value={search}
              onChange={(event) => writeSearch(event.target.value, {}, { replace: true })}
            />
          </PanelToolbar>
        ) : (
          <EmptyState title={t("campus.start")} action={addBuilding} />
        )}
        {campus.length > 0 && buildings.length === 0 && (
          <NoResults
            searchRef={searchRef}
            title={t("campus.noMatch")}
            onClear={() => writeSearch("")}
            clearLabel={t("finder.clear")}
          />
        )}
      </Panel>

      {buildings.map((building) => (
        <Panel key={building.id} surface="card" className="campus-building room-building">
          <PanelHeader
            icon={<Building2 aria-hidden="true" />}
            title={building.name}
            description={[building.code, building.row.address].filter(Boolean).join(", ")}
          />
          <PanelToolbar>
            <Button
              variant="secondary"
              onClick={() => setEditor({ kind: "building_floors", parent: building.id })}
            >
              <Layers aria-hidden="true" />
              {t("plan.addFloor")}
            </Button>
            {actions("buildings", building.row, building.name)}
          </PanelToolbar>
          <div className="campus-levels">
            {building.floors.length === 0 && <p>{t("campus.empty")}</p>}
            {[...building.floors].reverse().map((floor) => {
              const seats = t("room.capacity", {
                count: floor.rooms.reduce((sum, room) => sum + Number(room.capacity), 0),
              });
              return (
                <section key={floor.id} className="campus-level">
                  <div className="campus-level-heading" {...contextSurface}>
                    <ItemTitle group>{floor.name}</ItemTitle>
                    {!!floor.rooms.length &&
                      floor.rooms.length === floorById.get(floor.id)?.rooms.length && (
                        <span className="room-seats">
                          <Users size={16} aria-hidden="true" />
                          {seats}
                        </span>
                      )}
                    {actions(
                      "building_floors",
                      floor.row,
                      t("plan.floorLocation", { building: building.name, floor: floor.name }),
                    )}
                  </div>
                  {floor.rooms.length ? (
                    <ul className="room-directory">
                      {[...floor.rooms]
                        .sort((a, b) =>
                          String(a.code).localeCompare(String(b.code), undefined, {
                            numeric: true,
                          }),
                        )
                        .map((room) => (
                          <li key={String(room.id)}>
                            <NavigationButton
                              size="default"
                              aria-description={t("room.capacity", {
                                count: Number(room.capacity),
                              })}
                              aria-label={t("directory.open", {
                                room: [room.code, room.name].filter(Boolean).join(", "),
                              })}
                              onClick={() =>
                                setEvidence("rooms", {
                                  roomBuilding: building.id,
                                  roomOrigin: "buildings",
                                  record: String(room.id),
                                  roomTool: "",
                                  section: "",
                                  roomSearch: "",
                                  roomType: "",
                                  minimumCapacity: "",
                                })
                              }
                            >
                              <RoomIdentity room={room} name={String(room.name || "")} />
                            </NavigationButton>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p>{t("campus.emptyFloor")}</p>
                  )}
                </section>
              );
            })}
          </div>
        </Panel>
      ))}

      {editor && resource && (
        <RecordDialog
          title={editor.row ? editTitle(editor.kind) : (resource.createLabel ?? resource.title)}
          initial={editor.row ?? {}}
          editing={!!editor.row}
          fields={resource.fields.filter(
            (field) =>
              field.name !== "building_id" &&
              (!editor.row || resource.patchFields.includes(field.name)),
          )}
          onClose={() => setEditor(null)}
          onSave={async (values) => {
            if (editor.row) await patchRow(resource, editor.row, values);
            else
              await request("POST", resource.path, {
                body: resource.parseCreate(
                  editor.parent ? { ...values, building_id: editor.parent } : values,
                ),
              });
            await refresh();
            setEditor(null);
          }}
        />
      )}
    </Stack>
  );
}
