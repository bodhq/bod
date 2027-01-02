import type { ReservationSeriesRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordRow,
  schoolDay,
  timeLabel,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";

import { SeriesChange } from "../../booking/components/SeriesChange";
import { useReservationSeries, useSeriesDetail } from "../api";

export function SeriesView({ book, roomIds }: { book: () => void; roomIds: Set<string> }) {
  const { t } = useTranslation("reservations");
  const canBook = usePermissions()("reservations.use");
  const [id, select] = useQueryValue("series");
  const [occurrence, edit] = useQueryValue("occurrence");
  const list = useReservationSeries(true);
  const detail = useSeriesDetail(id);
  const close = () => select("", { occurrence: "" });
  const listPanel = (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("booking.series")}
        description={t("booking.seriesHint")}
      />
      <PanelToolbar>
        {canBook && <Button onClick={book}>{t("booking.createSeries")}</Button>}
      </PanelToolbar>
      <AsyncList
        state={queryContent(list, (rows) => rows)}
        onRetry={() => list.refetch()}
        label={t("booking.series")}
        empty={<EmptyState title={t("booking.noSeries")} />}
        getKey={(row) => row.id}
        className="ui-plain-list"
      >
        {(item) =>
          item.status === "loading" ? (
            <RecordRow pending />
          ) : (
            <SeriesSummary
              series={item.data}
              open={() => select(item.data.id, { occurrence: "" })}
            />
          )
        }
      </AsyncList>
      <LoadMore {...list.continuation} />
    </Panel>
  );
  if (!id) return listPanel;
  if (detail.isPending || detail.isError)
    return (
      <>
        {listPanel}
        <Dialog showCancel open size="wide" title={t("booking.series")} onClose={close}>
          {detail.isError ? (
            <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : (
            <LoadingState layout="list" />
          )}
        </Dialog>
      </>
    );
  const series = detail.data;
  const anchor = series.reservations.find(
    (row) => row.id === occurrence && row.status === "active",
  );
  return (
    <>
      {listPanel}
      <Dialog showCancel open size="wide" title={series.resource_name} onClose={close}>
        <Panel stack>
          {anchor && series.can_manage && (
            <SeriesChange
              key={anchor.id}
              room={roomIds.has(series.resource_id)}
              series={series}
              anchor={anchor}
              close={() => edit("")}
            />
          )}{" "}
          <ul className="ui-plain-list">
            {series.reservations.map((row) => (
              <RecordRow
                key={row.id}
                title={
                  <>
                    <DateText value={row.starts_at} includeTime />
                    {" – "}
                    {schoolDay(row.starts_at) === schoolDay(row.ends_at) ? (
                      timeLabel(row.ends_at)
                    ) : (
                      <DateText value={row.ends_at} includeTime />
                    )}
                  </>
                }
                actions={
                  row.status === "active" &&
                  series.can_manage && (
                    <Button variant="secondary" onClick={() => edit(row.id)}>
                      {t("booking.editOccurrence")}
                    </Button>
                  )
                }
              >
                <span>{row.purpose}</span>
                {row.quantity > 1 && <span>{t("units", { count: row.quantity })}</span>}
                {row.status === "cancelled" ? (
                  <Badge kind="status" tone="warning">
                    {t("cancelled")}
                  </Badge>
                ) : (
                  !row.availability_verified && (
                    <Badge kind="status" tone="warning">
                      {t("unverified")}
                    </Badge>
                  )
                )}
              </RecordRow>
            ))}
          </ul>
        </Panel>
      </Dialog>
    </>
  );
}

function SeriesSummary({ series, open }: { series: ReservationSeriesRead; open: () => void }) {
  const { t } = useTranslation("reservations");
  const active = series.reservations.filter((row) => row.status === "active");
  const first = active[0] ?? series.reservations[0];
  return (
    <RecordRow
      title={series.resource_name}
      open={{ label: t("booking.openSeries"), onClick: open }}
    >
      <span>{first?.purpose ?? series.definition.purpose}</span>
      {first && <DateText value={first.starts_at} includeTime />}
      <ValueText tone={active.length ? undefined : "warning"}>
        {active.length ? t("booking.seriesCount", { count: active.length }) : t("cancelled")}
      </ValueText>
    </RecordRow>
  );
}
