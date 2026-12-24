import type { RoomTransferCoverage } from "../transfer-draft";

import {
  Checkbox,
  EmptyState,
  Input,
  SelectionButton,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { roomOption } from "../connections";
import { transferLevels } from "../transfer-draft";

// pro vysvetleni znacek presunu, dostupnost vyjadri i textem.
export function TransferLegend() {
  const { t } = useTranslation("rooms");
  return (
    <ul className="transfer-key" aria-label={t("review.legend")}>
      {transferLevels.map((level) => (
        <li key={level.id} data-level={level.id}>
          <i aria-hidden="true" />
          {t(`level.${level.id}`)}
          {level.range && `, ${level.range}`}
        </li>
      ))}
    </ul>
  );
}

// pro prehled pokryti presunu, nezname hodnoty nevykladej jako nulove.
export function TransferCoverage({
  coverage,
  onSelect,
}: {
  coverage: RoomTransferCoverage;
  onSelect?: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset className="transfer-coverage" aria-label={t("review.coverage")}>
      {coverage.map(({ room, counts }) => {
        const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
        const description = transferLevels
          .map((level) => `${t(`level.${level.id}`)}: ${counts[level.id]}`)
          .join(", ");
        const content = (
          <>
            <span className="transfer-coverage-label">
              <strong>{room.code}</strong>
              <span>
                {counts.missing
                  ? t("review.remaining", { count: counts.missing })
                  : t("review.filled")}
              </span>
            </span>
            <span className="transfer-coverage-track" aria-hidden="true">
              {transferLevels.map(
                (level) =>
                  counts[level.id] > 0 && (
                    <span
                      key={level.id}
                      data-level={level.id}
                      style={{ width: `${(counts[level.id] / Math.max(1, total)) * 100}%` }}
                    />
                  ),
              )}
            </span>
          </>
        );
        return onSelect ? (
          <SelectionButton
            key={room.id}
            selected={false}
            variant="row"
            className="transfer-coverage-room"
            contentClassName="transfer-coverage-content"
            aria-label={t("review.roomCoverage", { code: room.code, description })}
            onClick={() => onSelect(room.id)}
          >
            {content}
          </SelectionButton>
        ) : (
          <div
            key={room.id}
            className="transfer-coverage-room"
            role="img"
            aria-label={t("review.roomCoverage", { code: room.code, description })}
          >
            {content}
          </div>
        );
      })}
    </fieldset>
  );
}

export function TransferOverview({
  coverage,
  onSelect,
}: {
  coverage: RoomTransferCoverage;
  onSelect?: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [query, filter] = useState("");
  const [onlyMissing, limit] = useState(false);
  const matchesText = textMatcher(query);
  const incomplete = coverage.filter((row) => row.counts.missing > 0);
  const matches = (onlyMissing ? incomplete : coverage)
    .filter((row) => matchesText(roomOption(row.room)))
    .sort((a, b) => b.counts.missing - a.counts.missing);
  return (
    <section className="ui-stack" aria-label={t("review.coverage")}>
      <div className="ui-form-grid" data-layout="filters">
        <Input
          type="search"
          label={t("review.coverage")}
          value={query}
          placeholder={t("plan.search")}
          onChange={(event) => filter(event.target.value)}
        />
        {(onlyMissing || incomplete.length > 0) && (
          <Checkbox
            label={t("routes.missingOrigins", { count: incomplete.length })}
            checked={onlyMissing}
            onChange={(event) => limit(event.target.checked)}
          />
        )}
      </div>
      <TransferLegend />
      {matches.length ? (
        <TransferCoverage coverage={matches} onSelect={onSelect} />
      ) : (
        <EmptyState title={t("verified.noMatch")} />
      )}
    </section>
  );
}
