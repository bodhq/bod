import type { RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../hooks/useTransferSetup";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  ChoiceGroup,
  Dialog,
  DialogActions,
  EmptyState,
  Input,
  NavigationButton,
  Select,
  SelectionButton,
  searchText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { displayCost, pairKey, roomOption } from "../connections";
import { TransferCostField } from "./TransferCostField";

export function RoomTransferBoard({
  setup,
  rooms,
}: {
  setup: ReturnType<typeof useTransferSetup>;
  rooms: RoomsRead[];
}) {
  const { t } = useTranslation("rooms");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [custom, setCustom] = useState("2");
  const [editing, setEditing] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const originId = setup.origin?.id;
  useEffect(() => {
    if (!originId) return;
    setSelected([]);
    setEditing(false);
    setAnnouncement("");
  }, [originId]);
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
    setEditing(false);
  };
  return (
    <div className="ui-stack">
      <Select
        label={t("board.origin")}
        value={origin.id}
        onValueChange={setup.setOriginId}
        disabled={busy}
      >
        {setup.coverage.map(({ room, counts }) => (
          <option key={room.id} value={room.id}>
            {t("board.originOption", { name: roomOption(room), count: counts.missing })}
          </option>
        ))}
      </Select>
      <p>{t("board.hint")}</p>
      <div className="ui-form-grid" data-layout="filters">
        <Input
          label={t("transfers.target")}
          placeholder={t("overview.searchHint")}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          value={search}
          disabled={busy}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Checkbox
          label={t("board.onlyMissing")}
          checked={onlyMissing}
          disabled={busy}
          onChange={(event) => setOnlyMissing(event.target.checked)}
        />
      </div>
      <div className="page-actions">
        <NavigationButton
          size="default"
          aria-label={t("board.selectVisible")}
          disabled={busy || !visible.length}
          onClick={() =>
            setSelected((previous) => [
              ...new Set([...previous, ...visible.map((room) => room.id)]),
            ])
          }
        >
          {t("board.selectVisible")}
        </NavigationButton>
        <NavigationButton
          size="default"
          aria-label={t("plan.undo")}
          disabled={busy || !setup.canUndo}
          onClick={() => {
            setup.undo();
            setSelected([]);
            setAnnouncement(t("board.undone"));
          }}
        >
          {t("plan.undo")}
        </NavigationButton>
        <NavigationButton
          size="default"
          aria-label={t("board.nextMissing")}
          disabled={
            busy ||
            !setup.coverage.some((item) => item.room.id !== origin.id && item.counts.missing > 0)
          }
          onClick={setup.nextMissing}
        >
          {t("board.nextMissing")}
        </NavigationButton>
      </div>
      {selected.length > 0 && (
        <section className="ui-stack" aria-label={t("board.selection")}>
          <BadgeGroup>
            <Badge kind="count">{t("plan.selectedCount", { count: selected.length })}</Badge>
          </BadgeGroup>
          <Checkbox
            label={t("board.both")}
            checked={setup.both}
            disabled={busy}
            onChange={(event) => setup.setBoth(event.target.checked)}
          />
          <div className="page-actions">
            <Button disabled={busy} onClick={() => setEditing(true)}>
              {t("board.setCost")}
            </Button>
            <Button variant="secondary" tone="danger" disabled={busy} onClick={() => assign(null)}>
              {t("board.unset")}
            </Button>
            <NavigationButton
              size="default"
              aria-label={t("plan.clearSelection")}
              disabled={busy}
              onClick={() => setSelected([])}
            >
              {t("plan.clearSelection")}
            </NavigationButton>
          </div>
        </section>
      )}
      <fieldset className="school-room-list" aria-label={t("board.targets", { code: origin.code })}>
        {visible.map((room) => {
          const cost = getCost(room.id);
          const reverse = index.get(pairKey({ from_room_id: room.id, to_room_id: origin.id }));
          const different =
            reverse === undefined
              ? cost !== undefined
              : cost === undefined || Number(reverse) !== Number(cost);
          return (
            <SelectionButton
              key={room.id}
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
              <span className="ui-stack items-start text-left">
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
                        cost: reverse === undefined ? t("transfers.unset") : displayCost(reverse),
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
      {announcement && <p role="status">{announcement}</p>}
      {editing &&
        createPortal(
          <Dialog
            open
            title={t("board.editTitle", { code: origin.code })}
            description={t("board.editHint", { count: selected.length })}
            onClose={() => setEditing(false)}
            showCancel
          >
            <div className="ui-stack">
              <ChoiceGroup
                label={t("board.presets")}
                value={["1", "5", "9"].includes(custom) ? custom : ""}
                onChange={setCustom}
                options={[
                  { value: "1", label: t("board.easy") },
                  { value: "5", label: t("board.medium") },
                  { value: "9", label: t("board.hard") },
                ]}
              />
              <TransferCostField
                label={t("board.cost")}
                description={t("board.costHint")}
                value={custom}
                onChange={setCustom}
              />
              <Checkbox
                label={t("board.both")}
                checked={setup.both}
                disabled={busy}
                onChange={(event) => setup.setBoth(event.target.checked)}
              />
            </div>
            <DialogActions>
              <Button disabled={busy} onClick={() => assign(custom)}>
                {t("board.apply")}
              </Button>
            </DialogActions>
          </Dialog>,
          document.body,
        )}
    </div>
  );
}
