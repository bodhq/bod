import type { RoomConnectionsRead, RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../hooks/useTransferSetup";

import {
  Button,
  DetailSection,
  DisclosureSummary,
  NavigationButton,
  RecordRow,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { connectionKey, displayCost } from "../connections";
import { TransferCoverage, TransferLegend } from "./TransferCoverage";

export function TransferReview({
  setup,
  rooms,
  saved,
  onInspect,
}: {
  setup: ReturnType<typeof useTransferSetup>;
  rooms: RoomsRead[];
  saved: RoomConnectionsRead[];
  onInspect: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const { t: coreT } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(setup.operations.length / 100));
  const currentPage = Math.min(page, pageCount - 1);
  const byId = new Map(rooms.map((room) => [room.id, room.code]));
  const original = new Map(saved.map((edge) => [connectionKey(edge), edge.relative_cost]));
  const counts = { create: 0, update: 0, delete: 0 };
  for (const operation of setup.operations) counts[operation.kind]++;
  const frozen = setup.save.submittedAt > 0;
  const missing = setup.coverage.find((item) => item.counts.missing > 0);
  return (
    <div className="ui-stack">
      {setup.plan.buildings.length > 0 && (
        <DetailSection title={t("review.layout")}>
          <ValueGroup>
            <ValueText>{t("review.buildings", { count: setup.plan.buildings.length })}</ValueText>
            <ValueText>
              {t("review.floors", {
                count: setup.plan.buildings.reduce((sum, item) => sum + item.floors.length, 0),
              })}
            </ValueText>
            <ValueText tone={setup.unplaced.length ? "warning" : "success"}>
              {t("review.unplaced", { count: setup.unplaced.length })}
            </ValueText>
          </ValueGroup>
          {setup.unplaced.length > 0 && (
            <ValueGroup>
              {setup.unplaced.slice(0, 12).map((room) => (
                <ValueText key={room.id}>{room.code}</ValueText>
              ))}
            </ValueGroup>
          )}
          <p>{t("plan.storageHint")}</p>
          <Button variant="secondary" onClick={setup.exportPlan}>
            {t("plan.export")}
          </Button>
        </DetailSection>
      )}
      <ValueGroup>
        <ValueText tone={setup.missing ? "warning" : "success"}>
          {t(setup.missing ? "review.missing" : "review.complete", { count: setup.missing })}
        </ValueText>
      </ValueGroup>
      <p>{t(setup.missing ? "review.missingHint" : "review.completeHint")}</p>
      {missing && (
        <Button variant="secondary" disabled={frozen} onClick={() => onInspect(missing.room.id)}>
          {t("review.fillMissing")}
        </Button>
      )}
      <TransferLegend />
      <TransferCoverage coverage={setup.coverage} onSelect={frozen ? undefined : onInspect} />
      <ValueGroup>
        <ValueText>{t("review.created", { count: counts.create })}</ValueText>
        <ValueText>{t("review.updated", { count: counts.update })}</ValueText>
        <ValueText tone={counts.delete ? "warning" : "neutral"}>
          {t("review.deleted", { count: counts.delete })}
        </ValueText>
      </ValueGroup>
      {counts.delete > 0 && <p>{t("review.deleteHint")}</p>}
      {setup.operations.length > 500 && (
        <p>{t("review.largeSave", { count: setup.operations.length })}</p>
      )}
      <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
        <DisclosureSummary>
          {t("review.changes", { count: setup.operations.length })}
        </DisclosureSummary>
        {expanded && (
          <>
            <ul className="ui-plain-list">
              {setup.operations
                .slice(currentPage * 100, (currentPage + 1) * 100)
                .map((operation) => {
                  const previous = original.get(connectionKey(operation));
                  return (
                    <RecordRow
                      key={connectionKey(operation)}
                      title={t("review.route", {
                        from: byId.get(operation.from_room_id),
                        to: byId.get(operation.to_room_id),
                      })}
                      metadata={
                        <>
                          <ValueText>
                            {t("review.before", {
                              value:
                                previous === undefined
                                  ? t("transfers.unset")
                                  : displayCost(previous),
                            })}
                          </ValueText>
                          <ValueText tone={operation.kind === "delete" ? "warning" : "info"}>
                            {t("review.after", {
                              value:
                                operation.kind === "delete"
                                  ? t("transfers.unset")
                                  : displayCost(operation.cost),
                            })}
                          </ValueText>
                        </>
                      }
                    />
                  );
                })}
            </ul>
            {pageCount > 1 && (
              <div className="page-actions">
                <NavigationButton
                  size="default"
                  aria-label={coreT("pagination.previous")}
                  disabled={!currentPage}
                  onClick={() => setPage(currentPage - 1)}
                >
                  {coreT("pagination.previous")}
                </NavigationButton>
                <ValueText>
                  {t("plan.page", { current: currentPage + 1, total: pageCount })}
                </ValueText>
                <NavigationButton
                  size="default"
                  aria-label={coreT("pagination.next")}
                  disabled={currentPage + 1 >= pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  {coreT("pagination.next")}
                </NavigationButton>
              </div>
            )}
          </>
        )}
      </details>
    </div>
  );
}
