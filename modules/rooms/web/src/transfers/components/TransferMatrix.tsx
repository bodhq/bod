import type { RoomConnectionsRead, RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../hooks/useTransferSetup";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  clampPageOffset,
  EmptyState,
  FormGrid,
  Input,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  SelectionButton,
  Stack,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { ArrowRightLeft, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { displayCost, pairKey, roomOption } from "../connections";
import { transferLevel } from "../transfer-draft";
import { TransferLegend } from "./TransferCoverage";

type Props = {
  rooms: RoomsRead[];
  connections: RoomConnectionsRead[];
  onEdit: (from: string, to: string) => void;
  initialTarget?: string;
  setup?: ReturnType<typeof useTransferSetup>;
};

export function TransferMatrix({ rooms, connections, onEdit, setup, initialTarget }: Props) {
  const { t } = useTranslation("rooms");
  const [fromQuery, fromSearch] = useState("");
  const [toQuery, toSearch] = useState("");
  const [target, setTarget] = useState(initialTarget ?? "");
  const detail = useRef<HTMLDivElement>(null);
  const limit = 10;
  const offsetFor = (id?: string) =>
    Math.max(0, Math.floor(rooms.findIndex((r) => r.id === id) / limit) * limit);
  const [rowPage, pageRows] = useState(() => offsetFor(setup?.origin?.id));
  const [colPage, pageCols] = useState(() => offsetFor(initialTarget));
  const index = useMemo(
    () => new Map(connections.map((edge) => [pairKey(edge), edge.relative_cost])),
    [connections],
  );
  const cost = (a: RoomsRead, b: RoomsRead) =>
    index.get(pairKey({ from_room_id: a.id, to_room_id: b.id }));
  const matchesFrom = textMatcher(fromQuery);
  const matchesTo = textMatcher(toQuery);
  const rows = rooms.filter((r) => matchesFrom(roomOption(r)));
  const cols = rooms.filter((r) => matchesTo(roomOption(r)));
  const origin = setup?.origin;
  const destination = rooms.find((r) => r.id === target);
  const selected = origin && destination && origin.id !== destination.id;
  const describe = (value?: string) =>
    value === undefined ? t("transfers.unset") : t("plan.cost", { cost: displayCost(value) });
  const route = (a: RoomsRead, b: RoomsRead) => t("plan.routeName", { from: a.code, to: b.code });
  const pick = (a: RoomsRead, b: RoomsRead) => {
    if (!setup) return onEdit(a.id, b.id);
    setup.setOriginId(a.id);
    setTarget(b.id);
  };
  const reverse = selected ? cost(destination, origin) : undefined;
  const rowStart = clampPageOffset(rowPage, rows.length, limit);
  const colStart = clampPageOffset(colPage, cols.length, limit);
  const rowItems = rows.slice(rowStart, rowStart + limit);
  const colItems = cols.slice(colStart, colStart + limit);
  useEffect(() => {
    if (!target || !origin?.id || !detail.current) return;
    const pane = detail.current;
    const grid = pane.parentElement;
    if (grid && pane.getBoundingClientRect().top > grid.getBoundingClientRect().top + 1) {
      pane.focus({ preventScroll: true });
      pane.scrollIntoView({ block: "start" });
    }
  }, [target, origin?.id]);
  return (
    <div className="transfer-matrix">
      <Stack spacing="compact">
        {rooms.length > limit && (
          <FormGrid layout="filters">
            <Input
              type="search"
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              label={t("verified.from")}
              value={fromQuery}
              onChange={(event) => {
                fromSearch(event.target.value);
                pageRows(0);
              }}
            />
            <Input
              type="search"
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              label={t("verified.to")}
              value={toQuery}
              onChange={(event) => {
                toSearch(event.target.value);
                pageCols(0);
              }}
            />
          </FormGrid>
        )}
        {rows.length > limit && (
          <div>
            <strong>{t("verified.from")}</strong>
            <Pagination
              label={t("verified.from")}
              pageSize={limit}
              offset={rowStart}
              count={rowItems.length}
              total={rows.length}
              onChange={pageRows}
            />
          </div>
        )}
        {cols.length > limit && (
          <div>
            <strong>{t("verified.to")}</strong>
            <Pagination
              label={t("verified.to")}
              pageSize={limit}
              offset={colStart}
              count={colItems.length}
              total={cols.length}
              onChange={pageCols}
            />
          </div>
        )}
        {rows.length && cols.length ? (
          <div className="transfer-matrix-scroll">
            <table aria-label={t("matrix.title")}>
              <thead>
                <tr>
                  <th scope="col">
                    {t("verified.from")}
                    {" ↓"}
                    <br />
                    {t("verified.to")}
                    {" →"}
                  </th>
                  {colItems.map((b) => (
                    <th key={b.id} scope="col" data-current={selected && destination.id === b.id}>
                      {b.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rowItems.map((a) => (
                  <tr key={a.id}>
                    <th scope="row" data-current={selected && origin.id === a.id}>
                      {a.code}
                    </th>
                    {colItems.map((b) => {
                      if (a.id === b.id)
                        return (
                          <td key={b.id} aria-hidden="true">
                            {"—"}
                          </td>
                        );
                      const value = cost(a, b);
                      return (
                        <td key={b.id} data-level={transferLevel(value)}>
                          <SelectionButton
                            variant="row"
                            title={route(a, b)}
                            aria-label={[route(a, b), describe(value)].join(", ")}
                            selected={!!selected && a.id === origin.id && b.id === destination.id}
                            onClick={() => pick(a, b)}
                          >
                            {value === undefined ? "+" : displayCost(value)}
                          </SelectionButton>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("overview.noMatch")} />
        )}
        <TransferLegend />
      </Stack>
      {setup && (
        <div ref={detail} tabIndex={-1} className="transfer-inspector">
          <Panel surface="card" stack="compact">
            <PanelHeader
              title={selected ? route(origin, destination) : t("board.setCost")}
              description={
                selected
                  ? [origin.name, destination.name].filter(Boolean).join(" → ")
                  : t("matrix.hint")
              }
            />
            {selected && (
              <>
                <div className="route-summary" aria-live="polite">
                  <strong>{describe(cost(origin, destination))}</strong>
                  <NavigationButton
                    size="default"
                    onClick={() => {
                      fromSearch("");
                      toSearch("");
                      pageRows(offsetFor(destination.id));
                      pageCols(offsetFor(origin.id));
                      pick(destination, origin);
                    }}
                  >
                    <ArrowRightLeft aria-hidden="true" />
                    {t("transfers.reverse", {
                      cost: reverse === undefined ? t("transfers.unset") : displayCost(reverse),
                    })}
                  </NavigationButton>
                </div>
                <Checkbox
                  label={t("board.both")}
                  checked={setup.both}
                  onChange={(e) => setup.setBoth(e.target.checked)}
                />
                <ChoiceGroup
                  layout="grid"
                  variant="filter"
                  label={t("matrix.quick")}
                  value={
                    setup.both &&
                    Number(cost(origin, destination)) !== Number(cost(destination, origin))
                      ? ""
                      : String(Number(cost(origin, destination)))
                  }
                  options={["1", "5", "9"].map((value, i) => ({
                    value,
                    label: t(i === 0 ? "board.easy" : i === 1 ? "board.medium" : "board.hard"),
                  }))}
                  onChange={(value) => setup.assign([destination.id], value)}
                  disabled={setup.save.submittedAt > 0}
                />
                <Button variant="secondary" onClick={() => onEdit(origin.id, destination.id)}>
                  {t("matrix.precise")}
                </Button>
              </>
            )}
            <NavigationButton
              size="default"
              disabled={!setup.canUndo}
              onClick={() => {
                setup.undo();
                setTarget("");
              }}
            >
              <Undo2 aria-hidden="true" />
              {t("plan.undo")}
            </NavigationButton>
          </Panel>
        </div>
      )}
    </div>
  );
}
