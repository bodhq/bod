import type { RoomConnectionsRead, RoomsRead } from "@bod/api-client/types.gen";
import type { useTransferSetup } from "../hooks/useTransferSetup";

import {
  Button,
  ChoiceGroup,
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
      {saved.length > 0 && !!setup.plan.buildings.length && (
        <div className="ui-stack" data-compact="true">
          <ChoiceGroup<typeof setup.recalculation>
            label={t("review.scope")}
            showLabel
            variant="filter"
            layout="wrap"
            stretch={false}
            value={setup.recalculation}
            disabled={frozen}
            options={[
              { value: "protected", label: t("review.protected") },
              { value: "changed", label: t("review.changed") },
              { value: "all", label: t("review.all") },
            ]}
            onChange={(value) => {
              setPage(0);
              setup.changeRecalculation(value);
            }}
          />
          <p className="school-local-note">
            {t(
              setup.recalculation === "changed"
                ? "review.changedHint"
                : setup.recalculation === "all"
                  ? "plan.recomputeHint"
                  : setup.hasBaseline
                    ? "plan.baselineHint"
                    : "plan.keepExistingHint",
            )}
          </p>
        </div>
      )}
      <ValueGroup>
        <ValueText tone={setup.missing ? "warning" : "success"}>
          {t(setup.missing ? "review.missing" : "review.complete", { count: setup.missing })}
        </ValueText>
      </ValueGroup>
      {!!setup.missing && <p>{t("review.missingHint")}</p>}
      {missing && (
        <Button variant="secondary" disabled={frozen} onClick={() => onInspect(missing.room.id)}>
          {t("review.fillMissing")}
        </Button>
      )}

      <div role="status">
        {setup.operations.length ? (
          <ValueGroup>
            {counts.create > 0 && (
              <ValueText>{t("review.created", { count: counts.create })}</ValueText>
            )}
            {counts.update > 0 && (
              <ValueText>{t("review.updated", { count: counts.update })}</ValueText>
            )}
            {counts.delete > 0 && (
              <ValueText tone="warning">{t("review.deleted", { count: counts.delete })}</ValueText>
            )}
          </ValueGroup>
        ) : (
          <ValueText>{t("review.unchanged")}</ValueText>
        )}
      </div>
      {counts.delete > 0 && <p>{t("review.deleteHint")}</p>}
      {setup.operations.length > 500 && (
        <p>{t("review.largeSave", { count: setup.operations.length })}</p>
      )}
      {setup.operations.length > 0 && (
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
                          from: byId.get(operation.from_room_id) ?? coreT("common.notAvailable"),
                          to: byId.get(operation.to_room_id) ?? coreT("common.notAvailable"),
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
      )}
      {setup.plan.buildings.length > 0 && (
        <DetailSection
          title={t("review.layout")}
          actions={
            <Button variant="secondary" onClick={setup.exportPlan}>
              {t("plan.export")}
            </Button>
          }
        >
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
          <p className="school-local-note">{t("plan.storageHint")}</p>
        </DetailSection>
      )}
      <details>
        <DisclosureSummary>{t("review.coverage")}</DisclosureSummary>
        <div className="ui-stack">
          <TransferLegend />
          <TransferCoverage coverage={setup.coverage} onSelect={frozen ? undefined : onInspect} />
        </div>
      </details>
    </div>
  );
}
