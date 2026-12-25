import type { RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../hooks/useTransferSetup";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  Input,
  MoreRows,
  NavigationButton,
  Select,
  SelectionButton,
  searchText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";

import { displayCost, pairKey, roomOption } from "../connections";
import { TransferCostField } from "./TransferCostField";

export function RoomTransferBoard({
  setup,
  rooms,
  selected,
  setSelected,
}: {
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  setup: ReturnType<typeof useTransferSetup>;
  rooms: RoomsRead[];
}) {
  const { t } = useTranslation("rooms");
  const [search, setSearch] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [custom, setCustom] = useState(
    () =>
      setup.effective.find(
        (edge) => edge.from_room_id === setup.origin?.id && edge.to_room_id === selected[0],
      )?.relative_cost ?? "2",
  );
  const pageSize = 8;
  const [offset, setOffset] = useState(() =>
    Math.max(
      0,
      Math.floor(
        rooms.filter((r) => r.id !== setup.origin?.id).findIndex((r) => r.id === selected[0]) /
          pageSize,
      ) * pageSize,
    ),
  );
  const [announcement, setAnnouncement] = useState("");
  const originId = setup.origin?.id;
  const lastOrigin = useRef(originId);
  useEffect(() => {
    if (!originId || lastOrigin.current === originId) return;
    lastOrigin.current = originId;
    setSelected([]);
    setOffset(0);
    setSearch("");
    setAnnouncement("");
  }, [originId, setSelected]);
  if (!setup.origin) return null;
  const origin = setup.origin;
  const index = new Map(setup.effective.map((edge) => [pairKey(edge), edge.relative_cost]));
  const changed = new Set(setup.edits.map(pairKey));
  const getCost = (id: string) => index.get(pairKey({ from_room_id: origin.id, to_room_id: id }));
  const visible = rooms.filter(
    (room) =>
      room.id !== origin.id &&
      searchText(roomOption(room)).includes(searchText(search)) &&
      (!onlyMissing || getCost(room.id) === undefined),
  );
  const busy = setup.save.isPending || setup.save.submittedAt > 0;
  const assign = (cost: string | null) => {
    if (!selected.length || busy) return;
    setup.assign(selected, cost);
    setAnnouncement(t("board.applied", { count: selected.length }));
    setSelected([]);
  };
  const start = offset < visible.length ? offset : 0;
  const page = visible.slice(0, start + pageSize);
  const picked = new Set(selected);
  const all = visible.length > 0 && visible.every((room) => picked.has(room.id));
  const missing = setup.coverage.some((row) => row.room.id !== origin.id && row.counts.missing);
  return (
    <div className="ui-stack route-exceptions">
      <div className="ui-form-grid" data-layout="filters">
        <Select
          searchable
          label={t("board.origin")}
          value={origin.id}
          onValueChange={setup.setOriginId}
          disabled={busy}
        >
          {setup.coverage.map(({ room, counts }) => (
            <option
              data-category={t(counts.missing ? "board.incompleteRoutes" : "board.completeRoutes")}
              key={room.id}
              value={room.id}
            >
              {counts.missing
                ? t("board.originOption", { name: roomOption(room), count: counts.missing })
                : roomOption(room)}
            </option>
          ))}
        </Select>
        <Input
          type="search"
          label={t("transfers.target")}
          placeholder={t("overview.searchHint")}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          value={search}
          disabled={busy}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
        />
      </div>
      <div className="route-exception-grid">
        <div className="ui-stack" data-compact="true">
          <div className="ui-inline-summary">
            <Checkbox
              label={t("board.visibleCount", { count: visible.length })}
              checked={all}
              disabled={busy || !visible.length}
              ref={(node) => {
                if (node) node.indeterminate = !all && visible.some((room) => picked.has(room.id));
              }}
              onChange={() => {
                const next = new Set(selected);
                for (const room of visible)
                  if (all) next.delete(room.id);
                  else next.add(room.id);
                setSelected([...next]);
              }}
            />
            <Checkbox
              label={t("board.onlyMissing")}
              checked={onlyMissing}
              disabled={busy}
              onChange={(event) => {
                setOnlyMissing(event.target.checked);
                setOffset(0);
              }}
            />
          </div>
          <fieldset
            className="school-room-list"
            aria-label={t("board.targets", { code: origin.code })}
          >
            {page.map((room) => {
              const cost = getCost(room.id);
              const reverse = index.get(pairKey({ from_room_id: room.id, to_room_id: origin.id }));
              const different =
                reverse === undefined
                  ? cost !== undefined
                  : cost === undefined || Number(reverse) !== Number(cost);
              return (
                <SelectionButton
                  key={room.id}
                  variant="row"
                  selected={selected.includes(room.id)}
                  disabled={busy}
                  onClick={() =>
                    setSelected((previous) =>
                      previous.includes(room.id)
                        ? previous.filter((id) => id !== room.id)
                        : [...previous, room.id],
                    )
                  }
                >
                  <span className="ui-stack items-start text-left" data-compact="true">
                    <strong>{roomOption(room)}</strong>
                    <BadgeGroup>
                      <ValueText tone={cost === undefined ? "warning" : "neutral"}>
                        {cost === undefined
                          ? t("transfers.unset")
                          : t("plan.cost", { cost: displayCost(cost) })}
                      </ValueText>
                      {different && (
                        <ValueText>
                          {t("transfers.reverse", {
                            cost:
                              reverse === undefined ? t("transfers.unset") : displayCost(reverse),
                          })}
                        </ValueText>
                      )}
                      {(changed.has(`${origin.id}/${room.id}`) ||
                        changed.has(`${room.id}/${origin.id}`)) && (
                        <Badge kind="status" tone="info">
                          {t("board.changed")}
                        </Badge>
                      )}
                      {!room.is_active && <Badge kind="status">{t("room.inactive")}</Badge>}
                    </BadgeGroup>
                  </span>
                </SelectionButton>
              );
            })}
          </fieldset>
          {!visible.length && (
            <EmptyState title={t("overview.noMatch")} description={t("board.noMatchHint")} />
          )}

          {visible.length > pageSize && (
            <MoreRows
              offset={start}
              total={visible.length}
              pageSize={pageSize}
              onChange={setOffset}
            />
          )}
          {missing && (
            <NavigationButton
              size="default"
              aria-label={t("board.nextMissing")}
              disabled={busy}
              onClick={setup.nextMissing}
            >
              {t("board.nextMissing")}
            </NavigationButton>
          )}
        </div>
        <section
          className="ui-stack route-exception-editor"
          data-compact="true"
          aria-label={t("board.selection")}
        >
          <div className="ui-inline-summary">
            <strong>{t("plan.selectedCount", { count: selected.length })}</strong>
            <NavigationButton
              size="default"
              aria-label={t("plan.clearSelection")}
              disabled={busy || !selected.length}
              onClick={() => setSelected([])}
            >
              {t("plan.clearSelection")}
            </NavigationButton>
          </div>
          {selected.length ? (
            <p>
              {t("board.journey", {
                from: origin.code,
                to: rooms
                  .filter((room) => picked.has(room.id))
                  .map((room) => room.code)
                  .join(", "),
              })}
            </p>
          ) : (
            <p>{t("board.hint")}</p>
          )}
          <ChoiceGroup
            layout="wrap"
            label={t("board.presets")}
            disabled={busy}
            value={["1", "5", "9"].includes(custom) ? custom : ""}
            onChange={setCustom}
            options={[
              { value: "1", label: t("board.easy") },
              { value: "5", label: t("board.medium") },
              { value: "9", label: t("board.hard") },
            ]}
          />
          <TransferCostField
            disabled={busy}
            label={t("board.cost")}
            value={custom}
            onChange={setCustom}
          />
          <Checkbox
            label={t("board.both")}
            checked={setup.both}
            disabled={busy}
            onChange={(event) => setup.setBoth(event.target.checked)}
          />
          <Button disabled={busy || !selected.length} onClick={() => assign(custom)}>
            {t("board.apply")}
          </Button>
          <div className="page-actions">
            <Button
              variant="secondary"
              disabled={busy || !setup.canUndo}
              onClick={() => {
                setup.undo();
                setSelected([]);
                setAnnouncement(t("board.undone"));
              }}
            >
              {t("plan.undo")}
            </Button>
            <Button
              variant="secondary"
              tone="danger"
              disabled={busy || !selected.length}
              onClick={() => assign(null)}
            >
              {t("board.unset")}
            </Button>
          </div>
          {announcement && <p role="status">{announcement}</p>}
        </section>
      </div>
    </div>
  );
}
