import type { SeriesPreviewEntry } from "@bod/api-client/types.gen";

import {
  Checkbox,
  dateLabel,
  EmptyState,
  NavigationButton,
  Pagination,
  ProgressMeter,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { reservationReasonKeys } from "../model";

const size = 6;
export function SeriesAvailability({
  entries,
  checking,
  excluded,
  toggle,
  blockers,
  choose,
  room,
}: {
  room: boolean;
  entries: SeriesPreviewEntry[];
  checking: boolean;
  excluded: string[];
  toggle: (day: string) => void;
  blockers: string[];
  choose: (start: string, end: string) => void;
}) {
  const { t } = useTranslation("reservations");
  const [offset, setOffset] = useState(0);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const included = entries.filter((row) => row.status !== "excluded");
  const issues = included.filter((row) => row.status !== "available" || !row.verified);
  const shown = issuesOnly && issues.length ? issues : entries;
  const start = offset < shown.length ? offset : 0;
  const page = shown.slice(start, start + size);
  const count = included.length - issues.length;
  const summary = t("booking.seriesReady", { count, total: included.length });
  return (
    <div className="ui-stack" data-compact="true" aria-busy={checking}>
      <div className="ui-inline-summary">
        <strong>{checking ? t("booking.reviewing") : summary}</strong>
        {issues.length > 0 && (
          <Checkbox
            checked={issuesOnly}
            label={t("booking.seriesIssues", { count: issues.length })}
            onChange={(event) => {
              setIssuesOnly(event.target.checked);
              setOffset(0);
            }}
          />
        )}
      </div>
      {included.length > 0 && <ProgressMeter label={summary} value={count} max={included.length} />}
      {!checking && blockers.length > 0 && (
        <ValueText tone="warning">
          {t(
            !included.length
              ? "booking.noneIncluded"
              : blockers.includes("reservation_series_purpose_required")
                ? "booking.needPurpose"
                : issues.length
                  ? "booking.excludeIssues"
                  : "booking.conflict",
          )}
        </ValueText>
      )}
      {!page.length ? (
        <EmptyState title={t("booking.seriesEmpty")} />
      ) : (
        <ul className="ui-plain-list">
          {page.map((row) => {
            const { starts_at: from, ends_at: to } = row;
            const ready = row.status === "available" && row.verified;
            return (
              <RecordRow
                key={row.local_date}
                title={
                  <Checkbox
                    label={dateLabel(row.local_date)}
                    checked={!excluded.includes(row.local_date)}
                    onChange={() => toggle(row.local_date)}
                  />
                }
                actions={
                  ready && from && to && row.local_date !== entries[0]?.local_date ? (
                    <NavigationButton
                      aria-label={t("booking.seriesDate", { date: dateLabel(row.local_date) })}
                      size="default"
                      disabled={checking}
                      onClick={() => choose(from, to)}
                    >
                      {t("booking.seriesUse")}
                    </NavigationButton>
                  ) : null
                }
              >
                <ValueText
                  tone={ready ? "success" : row.status === "excluded" ? undefined : "warning"}
                >
                  {t(`booking.series.${row.status}`)}
                </ValueText>
                {!room && row.available_quantity !== null && (
                  <small>{t("booking.seriesQuantity", { count: row.available_quantity })}</small>
                )}
                {!row.verified && row.status !== "excluded" && <p>{t("unverified")}</p>}
                {Array.from(
                  new Set(
                    row.reasons.map(
                      (reason) =>
                        reservationReasonKeys[reason as keyof typeof reservationReasonKeys] ??
                        "booking.reasonOther",
                    ),
                  ),
                ).map((reason) => (
                  <p key={reason}>{t(reason)}</p>
                ))}
              </RecordRow>
            );
          })}
        </ul>
      )}
      {shown.length > size && (
        <Pagination
          offset={start}
          total={shown.length}
          count={page.length}
          pageSize={size}
          onChange={setOffset}
        />
      )}
    </div>
  );
}
