import type { RoomConnectionsRead, RoomsRead } from "@bod/api-client/types.gen";
import type { RoomTransferCoverage } from "../transfer-draft";

import {
  Button,
  EmptyState,
  Input,
  SelectionButton,
  textMatcher,
  useTranslation,
  ValueText,
} from "@bod/core";
import { Pencil } from "lucide-react";
import { useState } from "react";

import { displayCost, pairKey, roomOption } from "../connections";
import { RouteDirectory } from "./RouteDirectory";

export function TransferDetails({
  rooms,
  connections,
  coverage,
  onEdit,
}: {
  rooms: RoomsRead[];
  connections: RoomConnectionsRead[];
  coverage: RoomTransferCoverage;
  onEdit?: (id: string, target?: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [originId, choose] = useState("");
  const [search, filter] = useState("");
  const directory = coverage.map(({ room, counts }) => ({
    id: room.id,
    code: room.code,
    label: roomOption(room),
    category: t(counts.missing ? "board.incompleteRoutes" : "board.completeRoutes"),
    note: counts.missing ? t("review.remaining", { count: counts.missing }) : undefined,
  }));
  const origin =
    directory.find((room) => room.id === originId) ?? directory.find((r) => r.note) ?? directory[0];
  if (!origin) return null;
  const index = new Map(connections.map((row) => [pairKey(row), row.relative_cost]));
  const matchesText = textMatcher(search);
  const items = rooms
    .filter((room) => room.id !== origin.id && matchesText(roomOption(room)))
    .map((room) => ({
      room,
      forward: index.get(`${origin.id}/${room.id}`),
      reverse: index.get(`${room.id}/${origin.id}`),
    }))
    .sort((a, b) => Number(a.forward !== undefined) - Number(b.forward !== undefined));
  return (
    <RouteDirectory
      rooms={directory}
      origin={origin}
      onChange={(id) => {
        choose(id);
        filter("");
      }}
    >
      <div className="route-search ui-filter-surface">
        <Input
          type="search"
          label={t("transfers.savedFrom", { code: origin.code })}
          placeholder={t("verified.search")}
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        {onEdit && (
          <Button variant="secondary" onClick={() => onEdit(origin.id)}>
            {t("transfers.editExceptions")}
          </Button>
        )}
      </div>
      {!items.length && <EmptyState title={t("overview.noMatch")} />}
      {items.length > 0 && (
        <div className="route-line route-columns" aria-hidden="true">
          <span className="route-identity">{t("verified.to")}</span>
          <span className="route-value">{t("routes.outbound")}</span>
          <span className="route-value">{t("routes.inbound")}</span>
          {onEdit && <span className="route-pencil" />}
        </div>
      )}
      <ul className="route-stops ui-plain-list">
        {items.map(({ room, forward, reverse }) => {
          const content = (
            <span className="route-line">
              <span className="route-identity">{roomOption(room)}</span>
              <span className="route-value">
                <small className="sr-only">{t("routes.outbound")}</small>
                {forward !== undefined ? (
                  displayCost(forward)
                ) : (
                  <ValueText tone="warning">{t("transfers.unset")}</ValueText>
                )}
              </span>
              <span className="route-value">
                <small className="sr-only">{t("routes.inbound")}</small>
                {reverse !== undefined ? (
                  displayCost(reverse)
                ) : (
                  <ValueText tone="warning">{t("transfers.unset")}</ValueText>
                )}
              </span>
              {onEdit && <Pencil size={15} aria-hidden="true" />}
            </span>
          );
          return (
            <li key={room.id}>
              {onEdit ? (
                <SelectionButton
                  variant="row"
                  selected={false}
                  onClick={() => onEdit(origin.id, room.id)}
                >
                  {content}
                </SelectionButton>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </RouteDirectory>
  );
}
